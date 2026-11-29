import { randomUUID } from "crypto";
import Decimal from "decimal.js";
import { AccountType } from "@prisma/client";
import { prisma } from "@/server/db/prisma";
import { writeAuditLog } from "@/server/audit/audit.service";
import { postJournalEntry } from "@/server/ledger/ledger.service";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/server/lib/errors";
import { RequestContext } from "@/server/lib/request-context";
import { OPENING_BALANCE_EQUITY_SLUG } from "./default-coa";

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "account"
  );
}

export async function listAccounts(userId: string, type?: AccountType) {
  return prisma.account.findMany({
    where: {
      userId,
      ...(type ? { type } : {}),
    },
    orderBy: [{ isActive: "desc" }, { type: "asc" }, { name: "asc" }],
  });
}

export async function createAccount(
  userId: string,
  input: {
    name: string;
    type: AccountType;
    openingBalance?: string | number;
    creditLimit?: string | number;
    currency?: string;
  },
  ctx: RequestContext
) {
  if (input.type === "EQUITY") {
    throw new ValidationError(
      "Akun bertipe EQUITY dikelola otomatis oleh sistem"
    );
  }

  const openingBalance = input.openingBalance
    ? new Decimal(input.openingBalance)
    : new Decimal(0);
  const creditLimit = input.creditLimit
    ? new Decimal(input.creditLimit)
    : new Decimal(0);

  if (!openingBalance.isFinite() || openingBalance.lt(0)) {
    throw new ValidationError("Saldo awal tidak boleh negatif");
  }
  if (!creditLimit.isFinite() || creditLimit.lt(0)) {
    throw new ValidationError("Limit kredit tidak boleh negatif");
  }

  const baseSlug = slugify(input.name);
  let slug = baseSlug;
  const existingSlug = await prisma.account.findUnique({
    where: { userId_slug: { userId, slug } },
    select: { id: true },
  });
  if (existingSlug) {
    slug = `${baseSlug}-${randomUUID().slice(0, 6)}`;
  }

  const account = await prisma.account.create({
    data: {
      userId,
      name: input.name.trim(),
      slug,
      type: input.type,
      currency: (input.currency ?? "IDR").toUpperCase(),
      cachedBalance: "0.00",
      creditLimit: input.type === "LIABILITY" ? creditLimit.toFixed(2) : "0.00",
      isSystem: false,
      isActive: true,
    },
  });

  await writeAuditLog({
    userId,
    action: "ACCOUNT_CREATED",
    entityType: "ACCOUNT",
    entityId: account.id,
    metadata: {
      name: account.name,
      type: account.type,
      openingBalance: openingBalance.toFixed(2),
    },
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
  });

  // Saldo awal wajib masuk melalui Double-Entry Journal (Opening Balance Equity)
  if (
    openingBalance.gt(0) &&
    (input.type === "ASSET" || input.type === "LIABILITY")
  ) {
    const equityAccount = await prisma.account.findUnique({
      where: {
        userId_slug: {
          userId,
          slug: OPENING_BALANCE_EQUITY_SLUG,
        },
      },
      select: { id: true },
    });

    if (!equityAccount) {
      throw new NotFoundError("Akun sistem Opening Balance Equity tidak ditemukan");
    }

    const lines =
      input.type === "ASSET"
        ? [
            {
              accountId: account.id,
              direction: "DEBIT" as const,
              amount: openingBalance,
              memo: `Saldo awal ${account.name}`,
            },
            {
              accountId: equityAccount.id,
              direction: "CREDIT" as const,
              amount: openingBalance,
              memo: `Modal saldo awal ${account.name}`,
            },
          ]
        : [
            {
              accountId: equityAccount.id,
              direction: "DEBIT" as const,
              amount: openingBalance,
              memo: `Saldo awal kewajiban ${account.name}`,
            },
            {
              accountId: account.id,
              direction: "CREDIT" as const,
              amount: openingBalance,
              memo: `Tagihan awal ${account.name}`,
            },
          ];

    await postJournalEntry({
      userId,
      idempotencyKey: `opening-${account.id}`,
      entryType: "OPENING",
      description: `Saldo Awal ${account.name}`,
      transactionDate: new Date(),
      lines,
      ctx,
    });
  }

  return prisma.account.findUniqueOrThrow({ where: { id: account.id } });
}

export async function updateAccount(
  userId: string,
  accountId: string,
  input: {
    name?: string;
    isActive?: boolean;
    creditLimit?: string | number;
  },
  ctx: RequestContext
) {
  const existing = await prisma.account.findFirst({
    where: { id: accountId, userId },
  });

  if (!existing) {
    throw new NotFoundError("Akun/dompet tidak ditemukan");
  }
  if (existing.isSystem && input.isActive === false) {
    throw new ConflictError("Akun sistem tidak dapat dinonaktifkan");
  }

  const updateData: {
    name?: string;
    isActive?: boolean;
    creditLimit?: string;
  } = {};

  if (input.name !== undefined) {
    updateData.name = input.name.trim();
  }
  if (input.isActive !== undefined) {
    updateData.isActive = input.isActive;
  }
  if (input.creditLimit !== undefined && existing.type === "LIABILITY") {
    const limit = new Decimal(input.creditLimit);
    if (!limit.isFinite() || limit.lt(0)) {
      throw new ValidationError("Limit kredit tidak boleh negatif");
    }
    updateData.creditLimit = limit.toFixed(2);
  }

  const updated = await prisma.account.update({
    where: { id: existing.id },
    data: updateData,
  });

  await writeAuditLog({
    userId,
    action: "ACCOUNT_UPDATED",
    entityType: "ACCOUNT",
    entityId: updated.id,
    metadata: updateData,
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
  });

  return updated;
}
