import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { getMonthlyBudgets, upsertBudget } from "@/server/budgets/budget.service";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";

const upsertBudgetSchema = z.object({
  categoryAccountId: z.string().uuid("Kategori tidak valid"),
  periodMonth: z.string().regex(/^\d{4}-\d{2}$/, "Format bulan harus YYYY-MM"),
  limitAmount: z.union([z.string(), z.number()]),
});

export async function GET(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const month = new URL(req.url).searchParams.get("month") ?? undefined;
    const data = await getMonthlyBudgets(session.sub, month);
    return NextResponse.json({ data });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}

export async function PUT(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = upsertBudgetSchema.parse(body);

    const budget = await upsertBudget(session.sub, parsed, ctx);
    return NextResponse.json({
      data: budget,
      message: "Batas anggaran berhasil disimpan",
    });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
