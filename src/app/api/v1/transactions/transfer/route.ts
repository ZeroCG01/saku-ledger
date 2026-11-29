import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { recordTransfer } from "@/server/ledger/ledger.service";
import { toErrorResponse } from "@/server/lib/errors";
import {
  getRequestContext,
  requireIdempotencyKey,
} from "@/server/lib/request-context";

const transferSchema = z.object({
  fromWalletAccountId: z.string().uuid("Dompet asal tidak valid"),
  toWalletAccountId: z.string().uuid("Dompet tujuan tidak valid"),
  amount: z.union([z.string(), z.number()]),
  adminFee: z.union([z.string(), z.number()]).optional(),
  description: z.string().trim().min(1, "Deskripsi wajib diisi").max(500),
  transactionDate: z.string().datetime().optional(),
});

export async function POST(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const idempotencyKey = requireIdempotencyKey(req);
    const body = await req.json();
    const parsed = transferSchema.parse(body);

    const result = await recordTransfer({
      userId: session.sub,
      idempotencyKey,
      fromWalletAccountId: parsed.fromWalletAccountId,
      toWalletAccountId: parsed.toWalletAccountId,
      amount: parsed.amount,
      adminFee: parsed.adminFee,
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
          ? "Transfer duplikat dicegah (idempotent replay)"
          : "Transfer antar dompet berhasil dicatat",
      },
      { status: result.idempotentReplay ? 200 : 201 }
    );
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
