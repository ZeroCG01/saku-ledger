import { describe, expect, it, beforeEach } from "vitest";
import { escapeCsvCell, buildCsv } from "@/server/analytics/csv";
import { hashPassword, verifyPassword, hashPin, verifyPin } from "@/server/auth/password";
import { clearRateLimits, enforceRateLimit } from "@/server/lib/rate-limit";
import { RateLimitError } from "@/server/lib/errors";

describe("Security Helpers (Password, PIN, Rate Limiter, CSV Injection)", () => {
  beforeEach(() => {
    clearRateLimits();
  });

  it("melakukan hash dan verifikasi password serta PIN 6 digit dengan benar", async () => {
    const pwHash = await hashPassword("BankGrade#2026");
    expect(pwHash).not.toBe("BankGrade#2026");
    expect(await verifyPassword("BankGrade#2026", pwHash)).toBe(true);
    expect(await verifyPassword("salah", pwHash)).toBe(false);

    const pinHash = await hashPin("123456");
    expect(await verifyPin("123456", pinHash)).toBe(true);
    expect(await verifyPin("654321", pinHash)).toBe(false);
  });

  it("membatasi request sesuai sliding-window rate limit", () => {
    enforceRateLimit("test:ip", 3, 60_000);
    enforceRateLimit("test:ip", 3, 60_000);
    enforceRateLimit("test:ip", 3, 60_000);

    expect(() => enforceRateLimit("test:ip", 3, 60_000)).toThrow(
      RateLimitError
    );
  });

  it("menetralkan CSV Formula Injection (=, +, -, @) dan meng-escape tanda kutip", () => {
    expect(escapeCsvCell("=SUM(A1:A10)")).toBe("'=SUM(A1:A10)");
    expect(escapeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(escapeCsvCell("-1000")).toBe("'-1000");
    expect(escapeCsvCell("@HYPERLINK")).toBe("'@HYPERLINK");
    expect(escapeCsvCell('Kopi "Susu", Besar')).toBe('"Kopi ""Susu"", Besar"');

    const csv = buildCsv(["Desc", "Amount"], [["=HACK", 50000]]);
    expect(csv).toBe("Desc,Amount\r\n'=HACK,50000");
  });
});
