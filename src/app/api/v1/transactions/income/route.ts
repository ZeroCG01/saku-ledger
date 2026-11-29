import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { recordIncome } from "@/server/ledger/ledger.service";
import { toErrorResponse } from "@/server/lib/errors";
import {
  getRequestContext,
  requireIdempotencyKey,
} from "@/server/lib/request-context";

const incomeSchema = z.object({
  walletAccountId: z.string().uuid("Dompet tujuan tidak valid"),
  incomeAccountId: z.string().uuid("Kategori pemasukan tidak valid"),
  amount: z.union([z.string(), z.number()]),
  description: z.string().trim().min(1, "Deskripsi wajib diisi").max(500),
  transactionDate: z.string().datetime().optional(),
});

export async function POST(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const idempotencyKey = requireIdempotencyKey(req);
    const body = await req.json();
    const parsed = incomeSchema.parse(body);

    const result = await recordIncome({
      userId: session.sub,
      idempotencyKey,
      walletAccountId: parsed.walletAccountId,
      incomeAccountId: parsed.incomeAccountId,
      amount: parsed.amount,
      description: parsed.description,
      transactionDate: parsed.transactionDate
        ? new Date(parsed.transactionDate)
        : new Date(),
      ctx,
    });

    return NextResponse.json(
      {
        data: result.entry,
        idempotentReplay: result.idempotentReplay,
        message: result.idempotentReplay
          ? "Transaksi duplikat dicegah (idempotent replay)"
          : "Pemasukan berhasil dicatat ke buku besar",
      },
      { status: result.idempotentReplay ? 200 : 201 }
    );
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
