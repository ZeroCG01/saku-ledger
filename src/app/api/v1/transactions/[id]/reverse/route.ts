import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { reverseJournalEntry } from "@/server/ledger/ledger.service";
import { toErrorResponse } from "@/server/lib/errors";
import {
  getRequestContext,
  requireIdempotencyKey,
} from "@/server/lib/request-context";

const reverseSchema = z.object({
  reason: z.string().trim().max(255).optional(),
  pin: z.string().regex(/^\d{6}$/, "PIN harus 6 digit angka").optional(),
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
    const body = await req.json().catch(() => ({}));
    const parsed = reverseSchema.parse(body);

    const result = await reverseJournalEntry({
      userId: session.sub,
      journalId: id,
      idempotencyKey,
      reason: parsed.reason,
      pin: parsed.pin,
      ctx,
    });

    return NextResponse.json(
      {
        data: result.entry,
        idempotentReplay: result.idempotentReplay,
        message: "Jurnal pembalik (reversal) berhasil dicatat",
      },
      { status: result.idempotentReplay ? 200 : 201 }
    );
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
