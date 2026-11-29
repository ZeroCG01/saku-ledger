import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { setTransactionPin } from "@/server/auth/auth.service";
import { requireSession } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { enforceRateLimit } from "@/server/lib/rate-limit";
import { getRequestContext } from "@/server/lib/request-context";

const pinSchema = z.object({
  currentPin: z.string().regex(/^\d{6}$/, "PIN harus 6 digit angka").optional(),
  newPin: z.string().regex(/^\d{6}$/, "PIN baru harus 6 digit angka"),
});

export async function POST(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    enforceRateLimit(`auth:pin:${session.sub}`, 10, 60_000 * 15);
    const body = await req.json();
    const parsed = pinSchema.parse(body);

    const result = await setTransactionPin(session.sub, parsed, ctx);

    return NextResponse.json({
      data: result,
      message: "PIN transaksi berhasil disimpan",
    });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
