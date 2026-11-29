import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/server/auth/session";
import { toErrorResponse, ValidationError } from "@/server/lib/errors";
import { enforceRateLimit } from "@/server/lib/rate-limit";
import { getRequestContext } from "@/server/lib/request-context";
import { scanReceipt } from "@/server/receipts/receipt.service";

export async function POST(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    // Rate limit per user agar kuota Gemini Free Tier aman (maks 20 scan / jam)
    enforceRateLimit(`receipt:scan:${session.sub}`, 20, 60_000 * 60);

    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new ValidationError("File foto struk wajib diunggah pada field 'file'");
    }

    const arrayBuffer = await file.arrayBuffer();
    const fileBuffer = Buffer.from(arrayBuffer);

    const result = await scanReceipt({
      userId: session.sub,
      fileBuffer,
      ctx,
    });

    return NextResponse.json(
      {
        data: result,
        message: result.fallbackUsed
          ? "Gambar struk tersimpan. Silakan lengkapi atau periksa nominal secara manual."
          : "Struk berhasil dibaca & diringkas otomatis. Silakan tinjau sebelum posting.",
      },
      { status: 201 }
    );
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
