export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function apiRequest<T>(
  url: string,
  options?: {
    method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
    body?: unknown;
    idempotencyKey?: string;
    formData?: FormData;
  }
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options?.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  let bodyInit: BodyInit | undefined;
  if (options?.formData) {
    bodyInit = options.formData;
  } else if (options?.body !== undefined) {
    headers["Content-Type"] = "application/json";
    bodyInit = JSON.stringify(options.body);
  }

  const res = await fetch(url, {
    method: options?.method ?? "GET",
    headers,
    body: bodyInit,
    credentials: "include",
  });

  const payload = await res.json().catch(() => null);

  if (!res.ok) {
    const message =
      payload?.error?.message ||
      `Permintaan gagal dengan status ${res.status}`;
    throw new ApiClientError(message, res.status, payload?.error?.code);
  }

  return payload as T;
}
