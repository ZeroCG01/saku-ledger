import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import {
  getRequestContext,
  requireIdempotencyKey,
} from "@/server/lib/request-context";
import { confirmReceiptToLedger } from "@/server/receipts/receipt.service";

const confirmReceiptSchema = z.object({
  walletAccountId: z.string().uuid("Dompet sumber tidak valid"),
  merchantName: z.string().trim().min(1, "Nama merchant wajib diisi").max(200),
  description: z.string().trim().max(500).optional(),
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

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const idempotencyKey = requireIdempotencyKey(req);
    const { id } = await context.params;
    const body = await req.json();
    const parsed = confirmReceiptSchema.parse(body);

    const result = await confirmReceiptToLedger({
      userId: session.sub,
      receiptId: id,
      idempotencyKey,
      walletAccountId: parsed.walletAccountId,
      merchantName: parsed.merchantName,
      description: parsed.description,
      transactionDate: parsed.transactionDate
        ? new Date(parsed.transactionDate)
        : new Date(),
      splits: parsed.splits,
      ctx,
    });

    return NextResponse.json(
      {
        data: result,
        message: "Struk dikonfirmasi & berhasil diposting ke buku besar",
      },
      { status: 201 }
    );
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
