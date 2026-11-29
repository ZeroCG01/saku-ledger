import { NextRequest, NextResponse } from "next/server";
import { getMonthlySummary } from "@/server/analytics/analytics.service";
import { requireSession } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";

export async function GET(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const month = new URL(req.url).searchParams.get("month") ?? undefined;
    const summary = await getMonthlySummary(session.sub, month);
    return NextResponse.json({ data: summary });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
