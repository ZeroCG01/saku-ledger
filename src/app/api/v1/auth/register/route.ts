import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { registerUser } from "@/server/auth/auth.service";
import { setSessionCookie } from "@/server/auth/session";
import { toErrorResponse } from "@/server/lib/errors";
import { enforceRateLimit } from "@/server/lib/rate-limit";
import { getRequestContext } from "@/server/lib/request-context";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(120),
  email: z.string().trim().email("Format email tidak valid").max(255),
  password: z
    .string()
    .min(8, "Password minimal 8 karakter")
    .max(128),
});

export async function POST(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    enforceRateLimit(`auth:register:${ctx.ipAddress}`, 10, 60_000 * 15);
    const body = await req.json();
    const parsed = registerSchema.parse(body);

    const { user, token } = await registerUser(parsed, ctx);
    await setSessionCookie(token);

    return NextResponse.json(
      {
        data: { user },
        message:
          "Registrasi berhasil. Kategori standar & akun saldo awal sudah disiapkan.",
      },
      { status: 201 }
    );
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
