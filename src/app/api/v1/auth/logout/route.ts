import { NextRequest, NextResponse } from "next/server";
import { writeAuditLog } from "@/server/audit/audit.service";
import { clearSessionCookie, getCurrentSession } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";

export async function POST(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await getCurrentSession();
    if (session) {
      await writeAuditLog({
        userId: session.sub,
        action: "AUTH_LOGOUT",
        entityType: "USER",
        entityId: session.sub,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
    }

    await clearSessionCookie();
    return NextResponse.json({ message: "Logout berhasil" });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
