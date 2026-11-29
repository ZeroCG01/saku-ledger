import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { recordExpense } from "@/server/ledger/ledger.service";
import { toErrorResponse } from "@/server/lib/errors";
import {
  getRequestContext,
  requireIdempotencyKey,
} from "@/server/lib/request-context";

const expenseSchema = z.object({
  walletAccountId: z.string().uuid("Dompet sumber tidak valid"),
  description: z.string().trim().min(1, "Deskripsi wajib diisi").max(500),
  transactionDate: z.string().datetime().optional(),
  splits: z
    .array(
      z.object({
        categoryAccountId: z.string().uuid("Kategori tidak valid"),
        amount: z.union([z.string(), z.number()]),
        memo: z.string().max(255).optional(),
      })
    )
    .min(1, "Minimal 1 kategori pengeluaran"),
});

export async function POST(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const idempotencyKey = requireIdempotencyKey(req);
    const body = await req.json();
    const parsed = expenseSchema.parse(body);

    const result = await recordExpense({
      userId: session.sub,
      idempotencyKey,
      walletAccountId: parsed.walletAccountId,
      description: parsed.description,
      transactionDate: parsed.transactionDate
        ? new Date(parsed.transactionDate)
        : new Date(),
      splits: parsed.splits,
      ctx,
    });

    return NextResponse.json(
      {
        data: result.entry,
        idempotentReplay: result.idempotentReplay,
        message: result.idempotentReplay
          ? "Transaksi duplikat dicegah (idempotent replay)"
          : "Pengeluaran berhasil dicatat ke buku besar",
      },
      { status: result.idempotentReplay ? 200 : 201 }
    );
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
