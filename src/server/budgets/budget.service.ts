import Decimal from "decimal.js";
import { prisma } from "@/server/db/prisma";
import { writeAuditLog } from "@/server/audit/audit.service";
import { parseMonthRange } from "@/server/analytics/analytics.service";
import { NotFoundError, ValidationError } from "@/server/lib/errors";
import { RequestContext } from "@/server/lib/request-context";

export type BudgetStatus = "UNSET" | "SAFE" | "WARNING" | "OVERBUDGET";

export async function getMonthlyBudgets(userId: string, monthParam?: string) {
  const range = parseMonthRange(monthParam);

  const [categories, budgets, expenseLines] = await Promise.all([
    prisma.account.findMany({
      where: { userId, type: "EXPENSE", isActive: true },
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    }),
    prisma.budget.findMany({
      where: { userId, periodMonth: range.month },
    }),
    prisma.ledgerLine.findMany({
      where: {
        journalEntry: {
          userId,
          transactionDate: { gte: range.start, lt: range.end },
        },
        account: { type: "EXPENSE" },
      },
      select: { accountId: true, direction: true, amount: true },
    }),
  ]);

  const budgetMap = new Map(budgets.map((b) => [b.categoryAccountId, b]));
  const spentMap = new Map<string, Decimal>();

  for (const line of expenseLines) {
    const amt = new Decimal(line.amount.toString());
    const delta = line.direction === "DEBIT" ? amt : amt.negated();
    const prev = spentMap.get(line.accountId) ?? new Decimal(0);
    spentMap.set(line.accountId, prev.plus(delta));
  }

  let totalBudgetLimit = new Decimal(0);
  let totalSpentOnBudgeted = new Decimal(0);

  const items = categories.map((cat) => {
    const budget = budgetMap.get(cat.id);
    const spent = Decimal.max(spentMap.get(cat.id) ?? new Decimal(0), 0);
    const limit = budget ? new Decimal(budget.limitAmount.toString()) : null;

    let usagePct = 0;
    let status: BudgetStatus = "UNSET";

    if (limit && limit.gt(0)) {
      totalBudgetLimit = totalBudgetLimit.plus(limit);
      totalSpentOnBudgeted = totalSpentOnBudgeted.plus(spent);
      usagePct = Number(spent.div(limit).times(100).toDecimalPlaces(1).toString());

      if (usagePct >= 100) {
        status = "OVERBUDGET";
      } else if (usagePct >= 75) {
        status = "WARNING";
      } else {
        status = "SAFE";
      }
    }

    return {
      budgetId: budget?.id ?? null,
      categoryAccountId: cat.id,
      categoryName: cat.name,
      categorySlug: cat.slug,
      periodMonth: range.month,
      limitAmount: limit ? Number(limit.toFixed(2)) : null,
      spentAmount: Number(spent.toFixed(2)),
      remainingAmount: limit ? Number(limit.minus(spent).toFixed(2)) : null,
      usagePct,
      status,
    };
  });

  return {
    month: range.month,
    totalBudgetLimit: Number(totalBudgetLimit.toFixed(2)),
    totalSpentOnBudgeted: Number(totalSpentOnBudgeted.toFixed(2)),
    items,
  };
}

export async function upsertBudget(
  userId: string,
  input: {
    categoryAccountId: string;
    periodMonth: string;
    limitAmount: string | number;
  },
  ctx: RequestContext
) {
  if (!/^\d{4}-\d{2}$/.test(input.periodMonth)) {
    throw new ValidationError("Format periodMonth harus YYYY-MM");
  }

  const limit = new Decimal(input.limitAmount);
  if (!limit.isFinite() || limit.lt(0)) {
    throw new ValidationError("Batas budget tidak boleh negatif");
  }

  const category = await prisma.account.findFirst({
    where: {
      id: input.categoryAccountId,
      userId,
      type: "EXPENSE",
    },
    select: { id: true, name: true },
  });

  if (!category) {
    throw new NotFoundError("Kategori pengeluaran tidak ditemukan");
  }

  const budget = await prisma.budget.upsert({
    where: {
      userId_categoryAccountId_periodMonth: {
        userId,
        categoryAccountId: category.id,
        periodMonth: input.periodMonth,
      },
    },
    create: {
      userId,
      categoryAccountId: category.id,
      periodMonth: input.periodMonth,
      limitAmount: limit.toFixed(2),
    },
    update: {
      limitAmount: limit.toFixed(2),
    },
  });

  await writeAuditLog({
    userId,
    action: "BUDGET_UPSERTED",
    entityType: "BUDGET",
    entityId: budget.id,
    metadata: {
      categoryName: category.name,
      periodMonth: input.periodMonth,
      limitAmount: limit.toFixed(2),
    },
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
  });

  return budget;
}
