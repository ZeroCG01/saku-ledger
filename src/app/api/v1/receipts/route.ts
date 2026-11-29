import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";
import { listReceipts } from "@/server/receipts/receipt.service";

export async function GET(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const limit = Number(new URL(req.url).searchParams.get("limit") ?? 25);
    const receipts = await listReceipts(
      session.sub,
      Number.isFinite(limit) ? limit : 25
    );
    return NextResponse.json({ data: receipts });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
