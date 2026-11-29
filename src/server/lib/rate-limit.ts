import { RateLimitError } from "./errors";

interface RateLimitBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitBucket>();

/**
 * Sliding-window in-memory rate limiter.
 * Cocok untuk single-instance dev/MVP dan mudah diganti ke Redis di produksi.
 */
export function enforceRateLimit(
  key: string,
  limit: number,
  windowMs: number
): void {
  const now = Date.now();
  const windowStart = now - windowMs;
  const bucket = buckets.get(key) ?? { timestamps: [] };

  bucket.timestamps = bucket.timestamps.filter((ts) => ts > windowStart);

  if (bucket.timestamps.length >= limit) {
    buckets.set(key, bucket);
    throw new RateLimitError(
      "Terlalu banyak permintaan dalam waktu singkat. Silakan tunggu sebentar."
    );
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
}

export function clearRateLimits(): void {
  buckets.clear();
}
