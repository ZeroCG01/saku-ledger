import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { updateAccount } from "@/server/accounts/account.service";
import { requireSession } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";

const updateAccountSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  isActive: z.boolean().optional(),
  creditLimit: z.union([z.string(), z.number()]).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateAccountSchema.parse(body);

    const updated = await updateAccount(session.sub, id, parsed, ctx);
    return NextResponse.json({
      data: updated,
      message: "Akun berhasil diperbarui",
    });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
