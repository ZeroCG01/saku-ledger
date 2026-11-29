import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/server/auth/session";
import { reconcileUserLedger } from "@/server/ledger/ledger.service";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";

export async function POST(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const report = await reconcileUserLedger(session.sub, ctx);

    return NextResponse.json({
      data: report,
      message: report.isHealthy
        ? "Rekonsiliasi lulus: seluruh saldo akun cocok 100% dengan buku besar"
        : "Peringatan: ditemukan ketidaksesuaian pada buku besar",
    });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
