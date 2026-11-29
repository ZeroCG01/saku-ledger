import { NextRequest, NextResponse } from "next/server";
import { exportMonthlyCsv } from "@/server/analytics/analytics.service";
import { writeAuditLog } from "@/server/audit/audit.service";
import { requireSession } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";

export async function GET(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const month = new URL(req.url).searchParams.get("month") ?? undefined;
    const result = await exportMonthlyCsv(session.sub, month);

    await writeAuditLog({
      userId: session.sub,
      action: "REPORT_EXPORTED_CSV",
      entityType: "REPORT",
      metadata: { month: result.month, filename: result.filename },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return new NextResponse(result.csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${result.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
