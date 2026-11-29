import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";
import {
  getReceiptById,
  rejectReceipt,
} from "@/server/receipts/receipt.service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const receipt = await getReceiptById(session.sub, id);
    return NextResponse.json({ data: receipt });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const updated = await rejectReceipt(session.sub, id, ctx);
    return NextResponse.json({
      data: updated,
      message: "Draft struk dibatalkan",
    });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
