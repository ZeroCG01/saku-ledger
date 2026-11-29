import { AccountType } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAccount, listAccounts } from "@/server/accounts/account.service";
import { requireSession } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";

const accountTypeEnum = z.enum([
  "ASSET",
  "LIABILITY",
  "EQUITY",
  "INCOME",
  "EXPENSE",
]);

const createAccountSchema = z.object({
  name: z.string().trim().min(2, "Nama akun minimal 2 karakter").max(100),
  type: z.enum(["ASSET", "LIABILITY", "INCOME", "EXPENSE"]),
  openingBalance: z.union([z.string(), z.number()]).optional(),
  creditLimit: z.union([z.string(), z.number()]).optional(),
  currency: z.string().length(3).optional(),
});

export async function GET(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const typeParam = new URL(req.url).searchParams.get("type");
    const parsedType = typeParam
      ? (accountTypeEnum.parse(typeParam) as AccountType)
      : undefined;

    const accounts = await listAccounts(session.sub, parsedType);
    return NextResponse.json({ data: accounts });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}

export async function POST(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = createAccountSchema.parse(body);

    const account = await createAccount(session.sub, parsed, ctx);
    return NextResponse.json(
      { data: account, message: "Akun berhasil dibuat" },
      { status: 201 }
    );
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
