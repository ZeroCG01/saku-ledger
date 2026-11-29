import { NextRequest, NextResponse } from "next/server";
import { listUserAuditLogs } from "@/server/audit/audit.service";
import { requireSession } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";

export async function GET(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const { searchParams } = new URL(req.url);
    const limit = Number(searchParams.get("limit") ?? 30);
    const offset = Number(searchParams.get("offset") ?? 0);

    const result = await listUserAuditLogs(session.sub, {
      limit: Number.isFinite(limit) ? limit : 30,
      offset: Number.isFinite(offset) ? offset : 0,
    });

    return NextResponse.json({ data: result });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
