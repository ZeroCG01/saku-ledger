import { AccountType, Prisma } from "@prisma/client";

export interface DefaultAccountTemplate {
  name: string;
  slug: string;
  type: AccountType;
  isSystem?: boolean;
}

export const OPENING_BALANCE_EQUITY_SLUG = "opening-balance-equity";
export const BANK_ADMIN_FEE_SLUG = "bank-admin-fee";

export const DEFAULT_CHART_OF_ACCOUNTS: DefaultAccountTemplate[] = [
  // System Equity Account for Opening Balances
  {
    name: "Saldo Awal (Opening Balance Equity)",
    slug: OPENING_BALANCE_EQUITY_SLUG,
    type: "EQUITY",
    isSystem: true,
  },
  // Default Starter Wallet (user can add BCA, Mandiri, Jago, GoPay, etc.)
  {
    name: "Dompet Tunai",
    slug: "wallet-cash",
    type: "ASSET",
  },
  // Default Income Categories
  { name: "Gaji", slug: "income-salary", type: "INCOME" },
  { name: "Bonus & Tunjangan", slug: "income-bonus", type: "INCOME" },
  { name: "Freelance & Proyek", slug: "income-freelance", type: "INCOME" },
  { name: "Bunga & Dividen", slug: "income-investment", type: "INCOME" },
  { name: "Pemasukan Lainnya", slug: "income-other", type: "INCOME" },
  // Default Expense Categories (selaras dengan auto-categorization struk)
  { name: "Makanan & Minuman", slug: "food-and-beverage", type: "EXPENSE" },
  { name: "Transportasi & BBM", slug: "transportation", type: "EXPENSE" },
  { name: "Belanja Harian & Groceries", slug: "groceries", type: "EXPENSE" },
  { name: "Tagihan & Utilitas", slug: "bills-and-utilities", type: "EXPENSE" },
  { name: "Kesehatan & Obat", slug: "healthcare", type: "EXPENSE" },
  { name: "Hiburan & Langganan", slug: "entertainment", type: "EXPENSE" },
  { name: "Pendidikan & Buku", slug: "education", type: "EXPENSE" },
  { name: "Belanja Pribadi & Elektronik", slug: "shopping", type: "EXPENSE" },
  {
    name: "Biaya Admin Bank",
    slug: BANK_ADMIN_FEE_SLUG,
    type: "EXPENSE",
    isSystem: true,
  },
  { name: "Pengeluaran Lainnya", slug: "expense-other", type: "EXPENSE" },
];

export async function seedDefaultChartOfAccounts(
  tx: Prisma.TransactionClient,
  userId: string
) {
  await tx.account.createMany({
    data: DEFAULT_CHART_OF_ACCOUNTS.map((acc) => ({
      userId,
      name: acc.name,
      slug: acc.slug,
      type: acc.type,
      currency: "IDR",
      isSystem: Boolean(acc.isSystem),
      isActive: true,
    })),
    skipDuplicates: true,
  });
}
