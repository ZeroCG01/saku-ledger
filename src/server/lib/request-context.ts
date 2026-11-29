import { randomUUID } from "crypto";
import { NextRequest } from "next/server";
import { ValidationError } from "./errors";

export interface RequestContext {
  requestId: string;
  ipAddress: string;
  userAgent: string;
}

export function getRequestContext(req: NextRequest): RequestContext {
  const requestId = req.headers.get("x-request-id") || randomUUID();
  const forwarded = req.headers.get("x-forwarded-for");
  const ipAddress =
    forwarded?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "127.0.0.1";
  const userAgent = (req.headers.get("user-agent") || "unknown").slice(0, 255);

  return { requestId, ipAddress, userAgent };
}

export function requireIdempotencyKey(req: NextRequest): string {
  const key = req.headers.get("idempotency-key")?.trim();
  if (!key || key.length < 8 || key.length > 128) {
    throw new ValidationError(
      "Header Idempotency-Key wajib disertakan (8-128 karakter) untuk mencegah transaksi ganda"
    );
  }
  return key;
}
