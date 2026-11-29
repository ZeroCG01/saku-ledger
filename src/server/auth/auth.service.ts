import { prisma } from "@/server/db/prisma";
import { seedDefaultChartOfAccounts } from "@/server/accounts/default-coa";
import { writeAuditLog } from "@/server/audit/audit.service";
import {
  ConflictError,
  UnauthorizedError,
  ValidationError,
} from "@/server/lib/errors";
import { RequestContext } from "@/server/lib/request-context";
import { hashPassword, hashPin, verifyPassword, verifyPin } from "./password";
import { signSessionToken } from "./session";

export async function registerUser(
  input: { name: string; email: string; password: string },
  ctx: RequestContext
) {
  const normalizedEmail = input.email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });

  if (existing) {
    throw new ConflictError("Email sudah terdaftar");
  }

  const passwordHash = await hashPassword(input.password);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name: input.name.trim(),
        email: normalizedEmail,
        passwordHash,
      },
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
      },
    });

    await seedDefaultChartOfAccounts(tx, created.id);

    await writeAuditLog(
      {
        userId: created.id,
        action: "AUTH_REGISTER",
        entityType: "USER",
        entityId: created.id,
        metadata: { email: created.email },
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      },
      tx
    );

    return created;
  });

  const token = await signSessionToken({
    sub: user.id,
    email: user.email,
    name: user.name,
  });

  return { user, token };
}

export async function loginUser(
  input: { email: string; password: string },
  ctx: RequestContext
) {
  const normalizedEmail = input.email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      name: true,
      passwordHash: true,
      pinHash: true,
    },
  });

  if (!user) {
    throw new UnauthorizedError("Email atau password salah");
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    await writeAuditLog({
      userId: user.id,
      action: "AUTH_LOGIN_FAILED",
      entityType: "USER",
      entityId: user.id,
      metadata: { reason: "INVALID_PASSWORD" },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });
    throw new UnauthorizedError("Email atau password salah");
  }

  await writeAuditLog({
    userId: user.id,
    action: "AUTH_LOGIN_SUCCESS",
    entityType: "USER",
    entityId: user.id,
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
  });

  const token = await signSessionToken({
    sub: user.id,
    email: user.email,
    name: user.name,
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      hasPin: Boolean(user.pinHash),
    },
    token,
  };
}

export async function setTransactionPin(
  userId: string,
  input: { currentPin?: string; newPin: string },
  ctx: RequestContext
) {
  if (!/^\d{6}$/.test(input.newPin)) {
    throw new ValidationError("PIN transaksi harus tepat 6 digit angka");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, pinHash: true },
  });

  if (!user) {
    throw new UnauthorizedError();
  }

  if (user.pinHash) {
    if (!input.currentPin) {
      throw new ValidationError("PIN saat ini wajib diisi untuk mengubah PIN");
    }
    const ok = await verifyPin(input.currentPin, user.pinHash);
    if (!ok) {
      await writeAuditLog({
        userId,
        action: "SECURITY_PIN_CHANGE_FAILED",
        entityType: "USER",
        entityId: userId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      throw new UnauthorizedError("PIN saat ini tidak sesuai");
    }
  }

  const newPinHash = await hashPin(input.newPin);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { pinHash: newPinHash },
    });

    await writeAuditLog(
      {
        userId,
        action: user.pinHash ? "SECURITY_PIN_CHANGED" : "SECURITY_PIN_ENABLED",
        entityType: "USER",
        entityId: userId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      },
      tx
    );
  });

  return { hasPin: true };
}

export async function assertValidPinIfEnabled(
  userId: string,
  pin: string | undefined,
  ctx: RequestContext
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { pinHash: true },
  });

  if (!user?.pinHash) {
    return;
  }

  if (!pin || !(await verifyPin(pin, user.pinHash))) {
    await writeAuditLog({
      userId,
      action: "SECURITY_PIN_VERIFY_FAILED",
      entityType: "USER",
      entityId: userId,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });
    throw new UnauthorizedError("PIN transaksi tidak valid");
  }
}
