import { randomUUID } from "crypto";
import { describe, expect, it, afterAll } from "vitest";
import { prisma } from "@/server/db/prisma";
import { registerUser } from "@/server/auth/auth.service";
import { createAccount } from "@/server/accounts/account.service";
import {
  reconcileUserLedger,
  recordExpense,
} from "@/server/ledger/ledger.service";
import { InsufficientBalanceError } from "@/server/lib/errors";

const shouldRun = process.env.RUN_INTEGRATION_TESTS === "true";

/**
 * Banking-Grade Integration & Concurrency Test Suite.
 * Jalankan setelah Supabase .env dikonfigurasi & schema di-push:
 *   $env:RUN_INTEGRATION_TESTS="true"; npm test
 */
describe.skipIf(!shouldRun)("Ledger Concurrency, Idempotency & Reconciliation (PostgreSQL)", () => {
  const createdUserIds: string[] = [];
  const ctx = {
    requestId: "test-concurrency",
    ipAddress: "127.0.0.1",
    userAgent: "vitest-integration",
  };

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      // Hapus jurnal (cascade ke ledger_lines) terlebih dahulu karena LedgerLine.account bersifat ON DELETE RESTRICT
      await prisma.journalEntry.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("mencegah race condition (10 pengeluaran paralel Rp20.000 dari saldo Rp100.000 -> tepat 5 sukses, 5 ditolak, saldo Rp0)", async () => {
    const email = `concurrency-${randomUUID().slice(0, 8)}@sakuledger.test`;
    const { user } = await registerUser(
      { name: "Concurrency Tester", email, password: "Password123!" },
      ctx
    );
    createdUserIds.push(user.id);

    const wallet = await createAccount(
      user.id,
      { name: "BCA Test", type: "ASSET", openingBalance: 100_000 },
      ctx
    );

    const foodCat = await prisma.account.findUniqueOrThrow({
      where: { userId_slug: { userId: user.id, slug: "food-and-beverage" } },
    });

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, idx) =>
        recordExpense({
          userId: user.id,
          idempotencyKey: `race-${randomUUID()}-${idx}`,
          walletAccountId: wallet.id,
          description: `Parallel expense #${idx}`,
          transactionDate: new Date(),
          splits: [{ categoryAccountId: foodCat.id, amount: 20_000 }],
          ctx,
        })
      )
    );

    const succeeded = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");

    expect(succeeded).toHaveLength(5);
    expect(failed).toHaveLength(5);
    for (const f of failed) {
      expect((f as PromiseRejectedResult).reason).toBeInstanceOf(
        InsufficientBalanceError
      );
    }

    const updatedWallet = await prisma.account.findUniqueOrThrow({
      where: { id: wallet.id },
    });
    expect(Number(updatedWallet.cachedBalance)).toBe(0);

    const report = await reconcileUserLedger(user.id);
    expect(report.isHealthy).toBe(true);
    expect(report.isLedgerBalanced).toBe(true);
    expect(report.discrepancies).toHaveLength(0);
  }, 20_000);

  it("menjamin idempotency saat 5 request paralel mengirim Idempotency-Key yang sama", async () => {
    const email = `idempotency-${randomUUID().slice(0, 8)}@sakuledger.test`;
    const { user } = await registerUser(
      { name: "Idempotency Tester", email, password: "Password123!" },
      ctx
    );
    createdUserIds.push(user.id);

    const wallet = await createAccount(
      user.id,
      { name: "Mandiri Test", type: "ASSET", openingBalance: 100_000 },
      ctx
    );

    const foodCat = await prisma.account.findUniqueOrThrow({
      where: { userId_slug: { userId: user.id, slug: "food-and-beverage" } },
    });

    const sharedKey = `same-key-${randomUUID()}`;
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        recordExpense({
          userId: user.id,
          idempotencyKey: sharedKey,
          walletAccountId: wallet.id,
          description: "Kopi double-click test",
          transactionDate: new Date(),
          splits: [{ categoryAccountId: foodCat.id, amount: 30_000 }],
          ctx,
        })
      )
    );

    const uniqueJournalIds = new Set(results.map((r) => r.entry.id));
    expect(uniqueJournalIds.size).toBe(1);

    const updatedWallet = await prisma.account.findUniqueOrThrow({
      where: { id: wallet.id },
    });
    expect(Number(updatedWallet.cachedBalance)).toBe(70_000);
  }, 20_000);
});
