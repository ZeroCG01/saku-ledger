import { NextResponse } from "next/server";
import { prisma } from "@/server/db/prisma";

export async function GET() {
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);
  let databaseStatus: "connected" | "not_configured" | "unreachable" =
    "not_configured";

  if (hasDatabaseUrl) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      databaseStatus = "connected";
    } catch {
      databaseStatus = "unreachable";
    }
  }

  return NextResponse.json({
    service: "sakuledger-api",
    status: "ok",
    database: databaseStatus,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    timestamp: new Date().toISOString(),
  });
}
