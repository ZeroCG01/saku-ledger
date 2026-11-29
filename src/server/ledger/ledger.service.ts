import Decimal from "decimal.js";
import { EntryType, Prisma } from "@prisma/client";
import { prisma } from "@/server/db/prisma";
import { BANK_ADMIN_FEE_SLUG } from "@/server/accounts/default-coa";
import { writeAuditLog } from "@/server/audit/audit.service";
import { assertValidPinIfEnabled } from "@/server/auth/auth.service";
import {
  ConflictError,
  InsufficientBalanceError,
  NotFoundError,
  ValidationError,
} from "@/server/lib/errors";
import { RequestContext } from "@/server/lib/request-context";
import {
  assertBalancedJournal,
  calculateBalanceDelta,
  JournalLineInput,
  LedgerAccountType,
} from "./normal-balance";

interface LockedAccountRow {
  id: string;
  name: string;
  type: LedgerAccountType;
  cached_balance: string;
  credit_limit: string;
  is_active: boolean;
}

export interface PostJournalInput {
  userId: string;
  idempotencyKey: string;
  entryType: EntryType;
  description: string;
  transactionDate: Date;
  lines: JournalLineInput[];
  reversedJournalId?: string;
  allowNegativeAsset?: boolean;
  ctx: RequestContext;
}

const journalInclude = {
  lines: {
    include: {
      account: {
        select: { id: true, name: true, slug: true, type: true, currency: true },
      },
    },
  },
  receipt: {
    select: { id: true, merchantName: true, summaryText: true },
  },
} satisfies Prisma.JournalEntryInclude;

async function findExistingJournalByIdempotency(
  userId: string,
  idempotencyKey: string
) {
  return prisma.journalEntry.findUnique({
    where: {
      userId_idempotencyKey: {
        userId,
        idempotencyKey,
      },
    },
    include: journalInclude,
  });
}

/**
 * Satu-satunya pintu masuk pencatatan transaksi di SakuLedger.
 * Menjamin: Double-Entry Balance, Idempotency, Row-Level Locking (deadlock-free),
 * Overdraft Protection, dan Audit Trail dalam satu transaksi ACID.
 */
export async function postJournalEntry(input: PostJournalInput) {
  const { debitTotal } = assertBalancedJournal(input.lines);

  // Fast-path idempotency check
  const existing = await findExistingJournalByIdempotency(
    input.userId,
    input.idempotencyKey
  );
  if (existing) {
    return { entry: existing, idempotentReplay: true };
  }

  try {
    const entry = await prisma.$transaction(
      async (tx) => {
        const uniqueAccountIds = Array.from(
          new Set(input.lines.map((l) => l.accountId))
        ).sort();

        // Kunci baris akun secara konsisten (ORDER BY id ASC) untuk mencegah deadlock & race condition
        const lockedRows = await tx.$queryRaw<LockedAccountRow[]>`
          SELECT
            id::text AS id,
            name,
            type::text AS type,
            cached_balance::text AS cached_balance,
            credit_limit::text AS credit_limit,
            is_active
          FROM accounts
          WHERE user_id = ${input.userId}::uuid
            AND id = ANY(${uniqueAccountIds}::uuid[])
          ORDER BY id ASC
          FOR UPDATE
        `;

        if (lockedRows.length !== uniqueAccountIds.length) {
          throw new NotFoundError(
            "Salah satu akun/dompet tidak ditemukan atau bukan milik Anda"
          );
        }

        const accountMap = new Map<string, LockedAccountRow>();
        for (const row of lockedRows) {
          if (!row.is_active) {
            throw new ValidationError(`Akun "${row.name}" sedang nonaktif`);
          }
          accountMap.set(row.id, row);
        }

        // Akumulasi delta per akun memakai Decimal
        const deltaMap = new Map<string, Decimal>();
        for (const line of input.lines) {
          const acc = accountMap.get(line.accountId)!;
          const delta = calculateBalanceDelta(
            acc.type,
            line.direction,
            line.amount
          );
          const prev = deltaMap.get(acc.id) ?? new Decimal(0);
          deltaMap.set(acc.id, prev.plus(delta));
        }

        // Validasi saldo & hitung saldo baru
        const updatedBalances = new Map<string, Decimal>();
        for (const [accId, delta] of deltaMap.entries()) {
          const acc = accountMap.get(accId)!;
          const currentBalance = new Decimal(acc.cached_balance);
          const nextBalance = currentBalance.plus(delta);

          if (
            acc.type === "ASSET" &&
            !input.allowNegativeAsset &&
            nextBalance.lt(0)
          ) {
            throw new InsufficientBalanceError(acc.name);
          }

          if (acc.type === "LIABILITY") {
            const limit = new Decimal(acc.credit_limit);
            if (limit.gt(0) && nextBalance.gt(limit)) {
              throw new InsufficientBalanceError(
                `${acc.name} (melebihi limit kredit)`
              );
            }
          }

          updatedBalances.set(accId, nextBalance);
        }

        // Insert immutable journal entry & ledger lines
        const createdEntry = await tx.journalEntry.create({
          data: {
            userId: input.userId,
            idempotencyKey: input.idempotencyKey,
            entryType: input.entryType,
            status: "POSTED",
            reversedJournalId: input.reversedJournalId ?? null,
            description: input.description.trim(),
            transactionDate: input.transactionDate,
            lines: {
              create: input.lines.map((line) => ({
                accountId: line.accountId,
                direction: line.direction,
                amount: new Decimal(line.amount).toFixed(2),
                memo: line.memo?.trim() || null,
              })),
            },
          },
          include: journalInclude,
        });

        // Update cached_balance pada akun yang terdampak
        for (const [accId, nextBalance] of updatedBalances.entries()) {
          await tx.account.update({
            where: { id: accId },
            data: { cachedBalance: nextBalance.toFixed(2) },
          });
        }

        // Jika reversal, tandai jurnal asli sebagai REVERSED (tetap immutable, tidak dihapus)
        if (input.reversedJournalId) {
          await tx.journalEntry.update({
            where: { id: input.reversedJournalId },
            data: { status: "REVERSED" },
          });
        }

        await writeAuditLog(
          {
            userId: input.userId,
            action:
              input.entryType === "REVERSAL"
                ? "LEDGER_REVERSED"
                : "LEDGER_POSTED",
            entityType: "JOURNAL_ENTRY",
            entityId: createdEntry.id,
            metadata: {
              entryType: input.entryType,
              totalAmount: debitTotal.toFixed(2),
              lineCount: input.lines.length,
              reversedJournalId: input.reversedJournalId ?? null,
            },
            ipAddress: input.ctx.ipAddress,
            userAgent: input.ctx.userAgent,
          },
          tx
        );

        return createdEntry;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 5000,
        timeout: 10000,
      }
    );

    return { entry, idempotentReplay: false };
  } catch (error) {
    // Jika terjadi race pada idempotencyKey yang sama secara paralel, kembalikan transaksi aslinya
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const replay = await findExistingJournalByIdempotency(
        input.userId,
        input.idempotencyKey
      );
      if (replay) {
        return { entry: replay, idempotentReplay: true };
      }
    }
    throw error;
  }
}

export async function recordExpense(params: {
  userId: string;
  idempotencyKey: string;
  walletAccountId: string;
  description: string;
  transactionDate: Date;
  splits: Array<{
    categoryAccountId: string;
    amount: string | number;
    memo?: string;
  }>;
  ctx: RequestContext;
}) {
  if (params.splits.length === 0) {
    throw new ValidationError("Minimal 1 kategori pengeluaran harus diisi");
  }

  // Validasi tipe akun sumber & kategori
  const accountIds = Array.from(
    new Set([
      params.walletAccountId,
      ...params.splits.map((s) => s.categoryAccountId),
    ])
  );
  const accounts = await prisma.account.findMany({
    where: { userId: params.userId, id: { in: accountIds } },
    select: { id: true, type: true, name: true },
  });
  const accMap = new Map(accounts.map((a) => [a.id, a]));

  const wallet = accMap.get(params.walletAccountId);
  if (!wallet || (wallet.type !== "ASSET" && wallet.type !== "LIABILITY")) {
    throw new ValidationError(
      "Dompet sumber harus bertipe ASSET (Bank/E-Wallet/Tunai) atau LIABILITY (Kartu Kredit)"
    );
  }

  let total = new Decimal(0);
  const lines: JournalLineInput[] = [];

  for (const split of params.splits) {
    const cat = accMap.get(split.categoryAccountId);
    if (!cat || cat.type !== "EXPENSE") {
      throw new ValidationError(
        "Akun kategori tujuan harus bertipe EXPENSE"
      );
    }
    const amt = new Decimal(split.amount);
    if (!amt.isFinite() || amt.lte(0)) {
      throw new ValidationError("Nominal pengeluaran harus > 0");
    }
    total = total.plus(amt);
    lines.push({
      accountId: split.categoryAccountId,
      direction: "DEBIT",
      amount: amt,
      memo: split.memo,
    });
  }

  // Kredit dompet sumber (ASSET berkurang / LIABILITY kartu kredit bertambah)
  lines.push({
    accountId: params.walletAccountId,
    direction: "CREDIT",
    amount: total,
    memo: params.description,
  });

  return postJournalEntry({
    userId: params.userId,
    idempotencyKey: params.idempotencyKey,
    entryType: "EXPENSE",
    description: params.description,
    transactionDate: params.transactionDate,
    lines,
    ctx: params.ctx,
  });
}

export async function recordIncome(params: {
  userId: string;
  idempotencyKey: string;
  walletAccountId: string;
  incomeAccountId: string;
  amount: string | number;
  description: string;
  transactionDate: Date;
  ctx: RequestContext;
}) {
  const accounts = await prisma.account.findMany({
    where: {
      userId: params.userId,
      id: { in: [params.walletAccountId, params.incomeAccountId] },
    },
    select: { id: true, type: true },
  });
  const accMap = new Map(accounts.map((a) => [a.id, a]));

  const wallet = accMap.get(params.walletAccountId);
  if (!wallet || (wallet.type !== "ASSET" && wallet.type !== "LIABILITY")) {
    throw new ValidationError("Dompet tujuan harus bertipe ASSET atau LIABILITY");
  }

  const incomeAcc = accMap.get(params.incomeAccountId);
  if (!incomeAcc || incomeAcc.type !== "INCOME") {
    throw new ValidationError("Kategori sumber harus bertipe INCOME");
  }

  const amt = new Decimal(params.amount);

  return postJournalEntry({
    userId: params.userId,
    idempotencyKey: params.idempotencyKey,
    entryType: "INCOME",
    description: params.description,
    transactionDate: params.transactionDate,
    lines: [
      {
        accountId: params.walletAccountId,
        direction: "DEBIT",
        amount: amt,
        memo: params.description,
      },
      {
        accountId: params.incomeAccountId,
        direction: "CREDIT",
        amount: amt,
        memo: params.description,
      },
    ],
    ctx: params.ctx,
  });
}

export async function recordTransfer(params: {
  userId: string;
  idempotencyKey: string;
  fromWalletAccountId: string;
  toWalletAccountId: string;
  amount: string | number;
  adminFee?: string | number;
  description: string;
  transactionDate: Date;
  ctx: RequestContext;
}) {
  if (params.fromWalletAccountId === params.toWalletAccountId) {
    throw new ValidationError("Dompet asal dan tujuan tidak boleh sama");
  }

  const amount = new Decimal(params.amount);
  const adminFee = params.adminFee ? new Decimal(params.adminFee) : new Decimal(0);

  if (!amount.isFinite() || amount.lte(0)) {
    throw new ValidationError("Nominal transfer harus > 0");
  }
  if (!adminFee.isFinite() || adminFee.lt(0)) {
    throw new ValidationError("Biaya admin tidak boleh negatif");
  }

  const wallets = await prisma.account.findMany({
    where: {
      userId: params.userId,
      id: { in: [params.fromWalletAccountId, params.toWalletAccountId] },
    },
    select: { id: true, type: true },
  });
  const walletMap = new Map(wallets.map((w) => [w.id, w]));

  const fromWallet = walletMap.get(params.fromWalletAccountId);
  const toWallet = walletMap.get(params.toWalletAccountId);

  if (
    !fromWallet ||
    !toWallet ||
    (fromWallet.type !== "ASSET" && fromWallet.type !== "LIABILITY") ||
    (toWallet.type !== "ASSET" && toWallet.type !== "LIABILITY")
  ) {
    throw new ValidationError(
      "Transfer hanya dapat dilakukan antar dompet ASSET atau LIABILITY"
    );
  }

  const lines: JournalLineInput[] = [
    {
      accountId: params.toWalletAccountId,
      direction: "DEBIT",
      amount,
      memo: `Transfer masuk: ${params.description}`,
    },
  ];

  if (adminFee.gt(0)) {
    const adminFeeAccount = await prisma.account.findUnique({
      where: {
        userId_slug: {
          userId: params.userId,
          slug: BANK_ADMIN_FEE_SLUG,
        },
      },
      select: { id: true },
    });

    if (!adminFeeAccount) {
      throw new NotFoundError("Akun Biaya Admin Bank tidak ditemukan");
    }

    lines.push({
      accountId: adminFeeAccount.id,
      direction: "DEBIT",
      amount: adminFee,
      memo: "Biaya admin transfer",
    });
  }

  lines.push({
    accountId: params.fromWalletAccountId,
    direction: "CREDIT",
    amount: amount.plus(adminFee),
    memo: `Transfer keluar: ${params.description}`,
  });

  return postJournalEntry({
    userId: params.userId,
    idempotencyKey: params.idempotencyKey,
    entryType: "TRANSFER",
    description: params.description,
    transactionDate: params.transactionDate,
    lines,
    ctx: params.ctx,
  });
}

export async function reverseJournalEntry(params: {
  userId: string;
  journalId: string;
  idempotencyKey: string;
  reason?: string;
  pin?: string;
  ctx: RequestContext;
}) {
  await assertValidPinIfEnabled(params.userId, params.pin, params.ctx);

  const original = await prisma.journalEntry.findFirst({
    where: { id: params.journalId, userId: params.userId },
    include: { lines: true },
  });

  if (!original) {
    throw new NotFoundError("Transaksi tidak ditemukan");
  }
  if (original.status === "REVERSED") {
    throw new ConflictError("Transaksi ini sudah pernah dibatalkan (REVERSED)");
  }
  if (original.entryType === "REVERSAL") {
    throw new ValidationError("Jurnal reversal tidak dapat di-reverse ulang");
  }

  const invertedLines: JournalLineInput[] = original.lines.map((line) => ({
    accountId: line.accountId,
    direction: line.direction === "DEBIT" ? "CREDIT" : "DEBIT",
    amount: line.amount.toString(),
    memo: `Reversal: ${line.memo ?? original.description ?? ""}`.trim(),
  }));

  const desc = params.reason?.trim()
    ? `Reversal (${params.reason.trim()}): ${original.description ?? ""}`
    : `Reversal: ${original.description ?? original.id}`;

  return postJournalEntry({
    userId: params.userId,
    idempotencyKey: params.idempotencyKey,
    entryType: "REVERSAL",
    description: desc,
    transactionDate: new Date(),
    lines: invertedLines,
    reversedJournalId: original.id,
    allowNegativeAsset: true,
    ctx: params.ctx,
  });
}

export async function listTransactions(
  userId: string,
  filters?: {
    month?: string;
    accountId?: string;
    entryType?: EntryType;
    search?: string;
    limit?: number;
    offset?: number;
  }
) {
  const limit = Math.min(Math.max(filters?.limit ?? 30, 1), 100);
  const offset = Math.max(filters?.offset ?? 0, 0);

  const where: Prisma.JournalEntryWhereInput = { userId };

  if (filters?.entryType) {
    where.entryType = filters.entryType;
  }

  if (filters?.search?.trim()) {
    where.description = {
      contains: filters.search.trim(),
      mode: "insensitive",
    };
  }

  if (filters?.accountId) {
    where.lines = {
      some: { accountId: filters.accountId },
    };
  }

  if (filters?.month && /^\d{4}-\d{2}$/.test(filters.month)) {
    const [yearStr, monthStr] = filters.month.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
    const end = new Date(Date.UTC(year, month, 1, 0, 0, 0));
    where.transactionDate = { gte: start, lt: end };
  }

  const [items, total] = await Promise.all([
    prisma.journalEntry.findMany({
      where,
      include: journalInclude,
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
      take: limit,
      skip: offset,
    }),
    prisma.journalEntry.count({ where }),
  ]);

  return { items, total, limit, offset };
}

/**
 * Self-Reconciliation Engine ala End-of-Day (EOD) Perbankan:
 * Memverifikasi 100% akun bahwa cached_balance === hasil hitung ulang SUM(ledger_lines)
 * dan keseluruhan buku besar seimbang (totalDebit === totalCredit).
 */
export async function reconcileUserLedger(
  userId: string,
  ctx?: RequestContext
) {
  const [accounts, aggregates] = await Promise.all([
    prisma.account.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        type: true,
        cachedBalance: true,
      },
    }),
    prisma.ledgerLine.groupBy({
      by: ["accountId", "direction"],
      where: { journalEntry: { userId } },
      _sum: { amount: true },
    }),
  ]);

  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);

  const lineMap = new Map<string, { debit: Decimal; credit: Decimal }>();
  for (const agg of aggregates) {
    const sumVal = new Decimal(agg._sum.amount?.toString() ?? "0");
    const entry = lineMap.get(agg.accountId) ?? {
      debit: new Decimal(0),
      credit: new Decimal(0),
    };
    if (agg.direction === "DEBIT") {
      entry.debit = entry.debit.plus(sumVal);
      totalDebit = totalDebit.plus(sumVal);
    } else {
      entry.credit = entry.credit.plus(sumVal);
      totalCredit = totalCredit.plus(sumVal);
    }
    lineMap.set(agg.accountId, entry);
  }

  const discrepancies: Array<{
    accountId: string;
    accountName: string;
    cachedBalance: string;
    computedBalance: string;
    difference: string;
  }> = [];

  for (const acc of accounts) {
    const totals = lineMap.get(acc.id) ?? {
      debit: new Decimal(0),
      credit: new Decimal(0),
    };
    const isDebitNormal = acc.type === "ASSET" || acc.type === "EXPENSE";
    const computed = isDebitNormal
      ? totals.debit.minus(totals.credit)
      : totals.credit.minus(totals.debit);
    const cached = new Decimal(acc.cachedBalance.toString());

    if (!computed.equals(cached)) {
      discrepancies.push({
        accountId: acc.id,
        accountName: acc.name,
        cachedBalance: cached.toFixed(2),
        computedBalance: computed.toFixed(2),
        difference: cached.minus(computed).toFixed(2),
      });
    }
  }

  const isLedgerBalanced = totalDebit.equals(totalCredit);
  const isHealthy = isLedgerBalanced && discrepancies.length === 0;

  if (ctx) {
    await writeAuditLog({
      userId,
      action: "SYSTEM_RECONCILE",
      entityType: "LEDGER",
      metadata: {
        isHealthy,
        isLedgerBalanced,
        checkedAccounts: accounts.length,
        discrepancyCount: discrepancies.length,
        totalDebit: totalDebit.toFixed(2),
        totalCredit: totalCredit.toFixed(2),
      },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });
  }

  return {
    isHealthy,
    isLedgerBalanced,
    checkedAccounts: accounts.length,
    totalDebit: totalDebit.toFixed(2),
    totalCredit: totalCredit.toFixed(2),
    discrepancies,
    checkedAt: new Date().toISOString(),
  };
}
