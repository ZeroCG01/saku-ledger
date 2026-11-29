import { EntryType } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { listTransactions } from "@/server/ledger/ledger.service";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";

const entryTypeEnum = z.enum([
  "EXPENSE",
  "INCOME",
  "TRANSFER",
  "REVERSAL",
  "OPENING",
]);

export async function GET(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const sp = new URL(req.url).searchParams;

    const entryTypeParam = sp.get("entryType");
    const entryType = entryTypeParam
      ? (entryTypeEnum.parse(entryTypeParam) as EntryType)
      : undefined;

    const limit = Number(sp.get("limit") ?? 30);
    const offset = Number(sp.get("offset") ?? 0);

    const result = await listTransactions(session.sub, {
      month: sp.get("month") ?? undefined,
      accountId: sp.get("accountId") ?? undefined,
      entryType,
      search: sp.get("search") ?? undefined,
      limit: Number.isFinite(limit) ? limit : 30,
      offset: Number.isFinite(offset) ? offset : 0,
    });

    return NextResponse.json({ data: result });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
