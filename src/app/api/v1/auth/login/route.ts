import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { loginUser } from "@/server/auth/auth.service";
import { setSessionCookie } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { enforceRateLimit } from "@/server/lib/rate-limit";
import { getRequestContext } from "@/server/lib/request-context";

const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid"),
  password: z.string().min(1, "Password wajib diisi"),
});

export async function POST(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    enforceRateLimit(`auth:login:${ctx.ipAddress}`, 15, 60_000 * 15);
    const body = await req.json();
    const parsed = loginSchema.parse(body);

    const { user, token } = await loginUser(parsed, ctx);
    await setSessionCookie(token);

    return NextResponse.json({
      data: { user },
      message: "Login berhasil",
    });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
