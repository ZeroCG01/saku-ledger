import Decimal from "decimal.js";
import { prisma } from "@/server/db/prisma";
import { ValidationError } from "@/server/lib/errors";
import { buildCsv } from "./csv";

export function parseMonthRange(monthStr?: string): {
  month: string;
  start: Date;
  end: Date;
  prevMonth: string;
  prevStart: Date;
  prevEnd: Date;
  daysInMonth: number;
} {
  const now = new Date();
  const target =
    monthStr && /^\d{4}-\d{2}$/.test(monthStr)
      ? monthStr
      : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const [yStr, mStr] = target.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  if (month < 1 || month > 12) {
    throw new ValidationError("Format bulan harus YYYY-MM");
  }

  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const prevDate = new Date(Date.UTC(year, month - 2, 1, 0, 0, 0));
  const prevMonth = `${prevDate.getUTCFullYear()}-${String(
    prevDate.getUTCMonth() + 1
  ).padStart(2, "0")}`;

  return {
    month: target,
    start,
    end,
    prevMonth,
    prevStart: prevDate,
    prevEnd: start,
    daysInMonth,
  };
}

function calcPercentChange(current: Decimal, previous: Decimal): number | null {
  if (previous.equals(0)) {
    return current.gt(0) ? 100 : 0;
  }
  return Number(
    current.minus(previous).div(previous).times(100).toDecimalPlaces(1).toString()
  );
}

export async function getMonthlySummary(userId: string, monthParam?: string) {
  const range = parseMonthRange(monthParam);

  const [wallets, currentLines, prevLines] = await Promise.all([
    prisma.account.findMany({
      where: {
        userId,
        type: { in: ["ASSET", "LIABILITY"] },
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        type: true,
        currency: true,
        cachedBalance: true,
        creditLimit: true,
      },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    }),
    prisma.ledgerLine.findMany({
      where: {
        journalEntry: {
          userId,
          transactionDate: { gte: range.start, lt: range.end },
        },
        account: {
          type: { in: ["INCOME", "EXPENSE"] },
        },
      },
      include: {
        account: { select: { id: true, name: true, slug: true, type: true } },
        journalEntry: {
          select: {
            id: true,
            transactionDate: true,
            description: true,
            entryType: true,
            receipt: { select: { merchantName: true } },
          },
        },
      },
    }),
    prisma.ledgerLine.findMany({
      where: {
        journalEntry: {
          userId,
          transactionDate: { gte: range.prevStart, lt: range.prevEnd },
        },
        account: {
          type: { in: ["INCOME", "EXPENSE"] },
        },
      },
      select: {
        direction: true,
        amount: true,
        account: { select: { type: true } },
      },
    }),
  ]);

  // 1. Net Worth = Total ASSET - Total LIABILITY
  let totalAssets = new Decimal(0);
  let totalLiabilities = new Decimal(0);
  for (const w of wallets) {
    const bal = new Decimal(w.cachedBalance.toString());
    if (w.type === "ASSET") {
      totalAssets = totalAssets.plus(bal);
    } else {
      totalLiabilities = totalLiabilities.plus(bal);
    }
  }
  const netWorth = totalAssets.minus(totalLiabilities);

  // 2. Previous month totals untuk perbandingan MoM
  let prevIncome = new Decimal(0);
  let prevExpense = new Decimal(0);
  for (const line of prevLines) {
    const amt = new Decimal(line.amount.toString());
    if (line.account.type === "INCOME") {
      prevIncome =
        line.direction === "CREDIT"
          ? prevIncome.plus(amt)
          : prevIncome.minus(amt);
    } else if (line.account.type === "EXPENSE") {
      prevExpense =
        line.direction === "DEBIT"
          ? prevExpense.plus(amt)
          : prevExpense.minus(amt);
    }
  }

  // 3. Current month totals, breakdown kategori, tren harian, & top 5 merchant
  let totalIncome = new Decimal(0);
  let totalExpense = new Decimal(0);

  const categoryMap = new Map<
    string,
    { accountId: string; name: string; slug: string; amount: Decimal }
  >();
  const dailyMap = new Map<string, { income: Decimal; expense: Decimal }>();
  const merchantMap = new Map<string, { name: string; amount: Decimal; count: number }>();

  for (let day = 1; day <= range.daysInMonth; day++) {
    const key = `${range.month}-${String(day).padStart(2, "0")}`;
    dailyMap.set(key, { income: new Decimal(0), expense: new Decimal(0) });
  }

  for (const line of currentLines) {
    const amt = new Decimal(line.amount.toString());
    const dateKey = line.journalEntry.transactionDate.toISOString().slice(0, 10);
    const dayBucket = dailyMap.get(dateKey);

    if (line.account.type === "INCOME") {
      const signed = line.direction === "CREDIT" ? amt : amt.negated();
      totalIncome = totalIncome.plus(signed);
      if (dayBucket) {
        dayBucket.income = dayBucket.income.plus(signed);
      }
    } else if (line.account.type === "EXPENSE") {
      const signed = line.direction === "DEBIT" ? amt : amt.negated();
      totalExpense = totalExpense.plus(signed);
      if (dayBucket) {
        dayBucket.expense = dayBucket.expense.plus(signed);
      }

      const catEntry = categoryMap.get(line.account.id) ?? {
        accountId: line.account.id,
        name: line.account.name,
        slug: line.account.slug,
        amount: new Decimal(0),
      };
      catEntry.amount = catEntry.amount.plus(signed);
      categoryMap.set(line.account.id, catEntry);

      if (line.direction === "DEBIT" && line.journalEntry.entryType !== "REVERSAL") {
        const merchantName =
          line.journalEntry.receipt?.merchantName?.trim() ||
          line.journalEntry.description?.trim() ||
          line.account.name;
        const mKey = merchantName.toLowerCase();
        const mEntry = merchantMap.get(mKey) ?? {
          name: merchantName,
          amount: new Decimal(0),
          count: 0,
        };
        mEntry.amount = mEntry.amount.plus(amt);
        mEntry.count += 1;
        merchantMap.set(mKey, mEntry);
      }
    }
  }

  const safeIncome = Decimal.max(totalIncome, 0);
  const safeExpense = Decimal.max(totalExpense, 0);
  const netCashflow = safeIncome.minus(safeExpense);

  const categoryBreakdown = Array.from(categoryMap.values())
    .filter((c) => c.amount.gt(0))
    .sort((a, b) => b.amount.comparedTo(a.amount))
    .map((c) => ({
      accountId: c.accountId,
      name: c.name,
      slug: c.slug,
      amount: Number(c.amount.toFixed(2)),
      percentage: safeExpense.gt(0)
        ? Number(c.amount.div(safeExpense).times(100).toDecimalPlaces(1).toString())
        : 0,
    }));

  const dailyTrend = Array.from(dailyMap.entries()).map(([date, val]) => ({
    date,
    day: date.slice(8, 10),
    income: Number(Decimal.max(val.income, 0).toFixed(2)),
    expense: Number(Decimal.max(val.expense, 0).toFixed(2)),
  }));

  const topMerchants = Array.from(merchantMap.values())
    .sort((a, b) => b.amount.comparedTo(a.amount))
    .slice(0, 5)
    .map((m) => ({
      name: m.name,
      amount: Number(m.amount.toFixed(2)),
      count: m.count,
    }));

  return {
    month: range.month,
    prevMonth: range.prevMonth,
    netWorth: Number(netWorth.toFixed(2)),
    totalAssets: Number(totalAssets.toFixed(2)),
    totalLiabilities: Number(totalLiabilities.toFixed(2)),
    totalIncome: Number(safeIncome.toFixed(2)),
    totalExpense: Number(safeExpense.toFixed(2)),
    netCashflow: Number(netCashflow.toFixed(2)),
    momIncomeChangePct: calcPercentChange(safeIncome, Decimal.max(prevIncome, 0)),
    momExpenseChangePct: calcPercentChange(safeExpense, Decimal.max(prevExpense, 0)),
    wallets: wallets.map((w) => ({
      ...w,
      cachedBalance: Number(w.cachedBalance.toString()),
      creditLimit: Number(w.creditLimit.toString()),
    })),
    categoryBreakdown,
    dailyTrend,
    topMerchants,
  };
}

export async function exportMonthlyCsv(userId: string, monthParam?: string) {
  const range = parseMonthRange(monthParam);

  const journals = await prisma.journalEntry.findMany({
    where: {
      userId,
      transactionDate: { gte: range.start, lt: range.end },
    },
    include: {
      lines: {
        include: {
          account: { select: { name: true, type: true } },
        },
      },
    },
    orderBy: { transactionDate: "asc" },
  });

  const headers = [
    "Tanggal",
    "Journal ID",
    "Tipe",
    "Status",
    "Deskripsi",
    "Akun",
    "Tipe Akun",
    "Posisi",
    "Nominal (IDR)",
    "Memo",
  ];

  const rows: unknown[][] = [];
  for (const j of journals) {
    const dateIso = j.transactionDate.toISOString();
    for (const line of j.lines) {
      rows.push([
        dateIso,
        j.id,
        j.entryType,
        j.status,
        j.description ?? "",
        line.account.name,
        line.account.type,
        line.direction,
        line.amount.toString(),
        line.memo ?? "",
      ]);
    }
  }

  return {
    month: range.month,
    filename: `sakuledger-mutasi-${range.month}.csv`,
    csv: buildCsv(headers, rows),
  };
}
