import { prisma } from "../src/server/db/prisma";
import { registerUser, setTransactionPin } from "../src/server/auth/auth.service";
import { createAccount } from "../src/server/accounts/account.service";
import {
  recordExpense,
  recordIncome,
  recordTransfer,
  reconcileUserLedger,
} from "../src/server/ledger/ledger.service";
import { upsertBudget } from "../src/server/budgets/budget.service";

const DEMO_EMAIL = "demo@sakuledger.id";
const DEMO_PASSWORD = "DemoBank#2026";
const DEMO_PIN = "123456";

const ctx = {
  requestId: "seed-demo-script",
  ipAddress: "127.0.0.1",
  userAgent: "sakuledger-seed",
};

async function main() {
  const existing = await prisma.user.findUnique({
    where: { email: DEMO_EMAIL },
    select: { id: true },
  });

  if (existing) {
    console.log(`Akun demo (${DEMO_EMAIL}) sudah ada. Melewati seeding.`);
    return;
  }

  console.log("Membuat akun demo SakuLedger & Chart of Accounts...");
  const { user } = await registerUser(
    {
      name: "Demo Recruiter",
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
    },
    ctx
  );

  await setTransactionPin(user.id, { newPin: DEMO_PIN }, ctx);

  // Buat dompet bank, e-wallet, dan kartu kredit dengan opening balance via Double-Entry Journal
  const bca = await createAccount(
    user.id,
    { name: "Bank BCA", type: "ASSET", openingBalance: 12_500_000 },
    ctx
  );
  const jago = await createAccount(
    user.id,
    { name: "Bank Jago", type: "ASSET", openingBalance: 5_000_000 },
    ctx
  );
  const gopay = await createAccount(
    user.id,
    { name: "GoPay", type: "ASSET", openingBalance: 450_000 },
    ctx
  );
  const ccMandiri = await createAccount(
    user.id,
    {
      name: "Kartu Kredit Mandiri",
      type: "LIABILITY",
      openingBalance: 0,
      creditLimit: 15_000_000,
    },
    ctx
  );

  const accounts = await prisma.account.findMany({
    where: { userId: user.id },
  });
  const bySlug = new Map(accounts.map((a) => [a.slug, a]));

  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(
    now.getMonth() + 1
  ).padStart(2, "0")}`;
  const daysAgo = (d: number) =>
    new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

  // 1. Pemasukan Gaji
  await recordIncome({
    userId: user.id,
    idempotencyKey: `seed-income-salary-${currentMonth}`,
    walletAccountId: bca.id,
    incomeAccountId: bySlug.get("income-salary")!.id,
    amount: 14_000_000,
    description: "Gaji Bulanan",
    transactionDate: daysAgo(12),
    ctx,
  });

  // 2. Transfer antar bank + biaya admin BI-FAST Rp2.500 (3 baris jurnal)
  await recordTransfer({
    userId: user.id,
    idempotencyKey: `seed-transfer-bca-gopay-${currentMonth}`,
    fromWalletAccountId: bca.id,
    toWalletAccountId: gopay.id,
    amount: 1_000_000,
    adminFee: 2_500,
    description: "Top Up GoPay dari BCA (BI-FAST)",
    transactionDate: daysAgo(10),
    ctx,
  });

  await recordTransfer({
    userId: user.id,
    idempotencyKey: `seed-transfer-bca-jago-${currentMonth}`,
    fromWalletAccountId: bca.id,
    toWalletAccountId: jago.id,
    amount: 3_000_000,
    adminFee: 0,
    description: "Alokasi Tabungan ke Bank Jago",
    transactionDate: daysAgo(9),
    ctx,
  });

  // 3. Pengeluaran harian & split multi-kategori
  await recordExpense({
    userId: user.id,
    idempotencyKey: `seed-exp-fore-${currentMonth}`,
    walletAccountId: gopay.id,
    description: "Fore Coffee Grand Indonesia",
    transactionDate: daysAgo(6),
    splits: [
      {
        categoryAccountId: bySlug.get("food-and-beverage")!.id,
        amount: 67_100,
        memo: "Iced Aren Latte + Butter Croissant + PPN",
      },
    ],
    ctx,
  });

  await recordExpense({
    userId: user.id,
    idempotencyKey: `seed-exp-supermarket-split-${currentMonth}`,
    walletAccountId: ccMandiri.id,
    description: "Belanja Bulanan Ranch Market (Split Kategori)",
    transactionDate: daysAgo(5),
    splits: [
      {
        categoryAccountId: bySlug.get("groceries")!.id,
        amount: 620_000,
        memo: "Bahan makanan & kebutuhan rumah",
      },
      {
        categoryAccountId: bySlug.get("healthcare")!.id,
        amount: 145_000,
        memo: "Vitamin & suplemen",
      },
    ],
    ctx,
  });

  await recordExpense({
    userId: user.id,
    idempotencyKey: `seed-exp-transport-${currentMonth}`,
    walletAccountId: gopay.id,
    description: "Pertamina & GoRide Mingguan",
    transactionDate: daysAgo(3),
    splits: [
      {
        categoryAccountId: bySlug.get("transportation")!.id,
        amount: 285_000,
        memo: "BBM + transportasi kantor",
      },
    ],
    ctx,
  });

  await recordExpense({
    userId: user.id,
    idempotencyKey: `seed-exp-bills-${currentMonth}`,
    walletAccountId: bca.id,
    description: "Tagihan Listrik PLN & Internet",
    transactionDate: daysAgo(2),
    splits: [
      {
        categoryAccountId: bySlug.get("bills-and-utilities")!.id,
        amount: 875_000,
        memo: "PLN + Fiber Internet",
      },
    ],
    ctx,
  });

  // 4. Budget Bulanan
  await upsertBudget(
    user.id,
    {
      categoryAccountId: bySlug.get("food-and-beverage")!.id,
      periodMonth: currentMonth,
      limitAmount: 2_000_000,
    },
    ctx
  );
  await upsertBudget(
    user.id,
    {
      categoryAccountId: bySlug.get("groceries")!.id,
      periodMonth: currentMonth,
      limitAmount: 1_500_000,
    },
    ctx
  );
  await upsertBudget(
    user.id,
    {
      categoryAccountId: bySlug.get("transportation")!.id,
      periodMonth: currentMonth,
      limitAmount: 800_000,
    },
    ctx
  );

  // 5. Verifikasi Rekonsiliasi Ledger setelah seeding
  const report = await reconcileUserLedger(user.id, ctx);
  console.log("Seeding selesai!");
  console.log(`Login Demo : ${DEMO_EMAIL}`);
  console.log(`Password   : ${DEMO_PASSWORD}`);
  console.log(`PIN        : ${DEMO_PIN}`);
  console.log(
    `Rekonsiliasi: ${report.isHealthy ? "HEALTHY (0 selisih)" : "UNHEALTHY"} | Debit=${report.totalDebit} | Kredit=${report.totalCredit}`
  );
}

main()
  .catch((err) => {
    console.error("Gagal menjalankan seed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
