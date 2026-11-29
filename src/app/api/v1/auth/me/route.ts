import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db/prisma";
import { requireSession } from "@/server/auth/session";
import { NotFoundError, toErrorResponse } from "@/server/lib/errors";
import { getRequestContext } from "@/server/lib/request-context";

export async function GET(req: NextRequest) {
  const ctx = getRequestContext(req);
  try {
    const session = await requireSession();
    const user = await prisma.user.findUnique({
      where: { id: session.sub },
      select: {
        id: true,
        email: true,
        name: true,
        pinHash: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new NotFoundError("Pengguna tidak ditemukan");
    }

    return NextResponse.json({
      data: {
        id: user.id,
        email: user.email,
        name: user.name,
        hasPin: Boolean(user.pinHash),
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    return toErrorResponse(error, ctx.requestId);
  }
}
