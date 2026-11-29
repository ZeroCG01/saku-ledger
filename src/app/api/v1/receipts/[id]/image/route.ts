import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";
import { getReceiptImageBuffer } from "@/server/receipts/receipt.service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const { buffer, mimeType } = await getReceiptImageBuffer(session.sub, id);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
