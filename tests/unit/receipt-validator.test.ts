import { describe, expect, it } from "vitest";
import { detectImageMimeFromMagicBytes } from "@/server/receipts/file-security";
import {
  buildReceiptSummaryText,
  validateReceiptMath,
} from "@/server/receipts/receipt-validator";

describe("Receipt File Security (Magic Bytes)", () => {
  it("mendeteksi JPEG, PNG, dan WebP asli dengan benar", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);
    const webp = Buffer.from("RIFF1234WEBP", "ascii");

    expect(detectImageMimeFromMagicBytes(jpeg)).toBe("image/jpeg");
    expect(detectImageMimeFromMagicBytes(png)).toBe("image/png");
    expect(detectImageMimeFromMagicBytes(webp)).toBe("image/webp");
  });

  it("menolak file non-gambar meskipun disamarkan (HTML/script/text)", () => {
    const fake = Buffer.from("<script>alert('xss')</script>", "utf-8");
    expect(detectImageMimeFromMagicBytes(fake)).toBeNull();
  });
});

describe("Receipt Math Validation & Summary Builder", () => {
  it("lulus validasi ketika subtotal + pajak + service - diskon === grand_total", () => {
    const result = validateReceiptMath({
      subtotal: 61000,
      tax_amount: 6100,
      service_charge: 3050,
      discount_amount: 5000,
      grand_total: 65150,
      confidence_score: 0.94,
    });

    expect(result.isMathConsistent).toBe(true);
    expect(result.needsManualCheck).toBe(false);
    expect(result.discrepancyNote).toBeNull();
  });

  it("menandai needsManualCheck jika ada selisih angka signifikan", () => {
    const result = validateReceiptMath({
      subtotal: 50000,
      tax_amount: 5000,
      service_charge: 0,
      discount_amount: 0,
      grand_total: 75000,
      confidence_score: 0.9,
    });

    expect(result.isMathConsistent).toBe(false);
    expect(result.needsManualCheck).toBe(true);
    expect(result.discrepancyNote).toContain("Selisih hitung struk");
  });

  it("menandai needsManualCheck jika confidence score AI < 0.70", () => {
    const result = validateReceiptMath({
      subtotal: 20000,
      tax_amount: 0,
      service_charge: 0,
      discount_amount: 0,
      grand_total: 20000,
      confidence_score: 0.55,
    });

    expect(result.isMathConsistent).toBe(true);
    expect(result.needsManualCheck).toBe(true);
  });

  it("membentuk ringkasan pengeluaran bahasa Indonesia yang informatif", () => {
    const text = buildReceiptSummaryText({
      merchantName: "Fore Coffee",
      grandTotal: 67100,
      itemCount: 2,
      hasTaxOrService: true,
      categoryName: "Makanan & Minuman",
    });

    expect(text).toContain("Fore Coffee");
    expect(text).toContain("2 item + pajak/layanan");
    expect(text).toContain("Makanan & Minuman");
  });
});
