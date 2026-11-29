import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/prisma";

export interface WriteAuditInput {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string;
  userAgent?: string;
}

type DbClient = Prisma.TransactionClient | typeof prisma;

export async function writeAuditLog(
  input: WriteAuditInput,
  db: DbClient = prisma
) {
  return db.auditLog.create({
    data: {
      userId: input.userId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? undefined,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    },
  });
}

export async function listUserAuditLogs(
  userId: string,
  options?: { limit?: number; offset?: number }
) {
  const limit = Math.min(Math.max(options?.limit ?? 30, 1), 100);
  const offset = Math.max(options?.offset ?? 0, 0);

  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.auditLog.count({ where: { userId } }),
  ]);

  return { items, total, limit, offset };
}
