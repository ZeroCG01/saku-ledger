import Decimal from "decimal.js";
import { z } from "zod";
import { formatIDR } from "@/lib/format";

export const extractedReceiptItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  qty: z.number().int().min(1).max(9999).default(1),
  unit_price: z.number().min(0),
  total_price: z.number().min(0),
});

export const rawReceiptExtractionSchema = z.object({
  merchant_name: z.string().trim().min(1).max(200).nullable().default(null),
  transaction_date: z.string().trim().nullable().default(null),
  currency: z.string().trim().default("IDR"),
  items: z.array(extractedReceiptItemSchema).default([]),
  subtotal: z.number().min(0).nullable().default(null),
  tax_amount: z.number().min(0).nullable().default(null),
  service_charge: z.number().min(0).nullable().default(null),
  discount_amount: z.number().min(0).nullable().default(null),
  grand_total: z.number().min(0).nullable().default(null),
  suggested_category_slug: z.string().trim().nullable().default(null),
  confidence_score: z.number().min(0).max(1).default(0.5),
  summary_text: z.string().trim().max(500).nullable().default(null),
});

export type RawReceiptExtraction = z.infer<typeof rawReceiptExtractionSchema>;

export interface ValidatedReceiptMath {
  isMathConsistent: boolean;
  needsManualCheck: boolean;
  discrepancyNote: string | null;
  computedTotal: string | null;
}

/**
 * Validasi defensif hasil ekstraksi struk:
 * Mengecek apakah subtotal + tax + service_charge - discount === grand_total
 * (toleransi pembulatan struk kasir Rp100).
 */
export function validateReceiptMath(
  data: Pick<
    RawReceiptExtraction,
    | "subtotal"
    | "tax_amount"
    | "service_charge"
    | "discount_amount"
    | "grand_total"
    | "confidence_score"
  >
): ValidatedReceiptMath {
  if (data.grand_total === null || data.grand_total <= 0) {
    return {
      isMathConsistent: false,
      needsManualCheck: true,
      discrepancyNote: "Total akhir struk belum terbaca, mohon isi manual.",
      computedTotal: null,
    };
  }

  let isMathConsistent = true;
  let discrepancyNote: string | null = null;
  let computedTotal: string | null = null;

  if (data.subtotal !== null) {
    const subtotal = new Decimal(data.subtotal);
    const tax = new Decimal(data.tax_amount ?? 0);
    const service = new Decimal(data.service_charge ?? 0);
    const discount = new Decimal(data.discount_amount ?? 0);
    const grand = new Decimal(data.grand_total);

    const computed = subtotal.plus(tax).plus(service).minus(discount);
    computedTotal = computed.toFixed(2);

    const diff = computed.minus(grand).abs();
    if (diff.gt(100)) {
      isMathConsistent = false;
      discrepancyNote = `Selisih hitung struk terdeteksi: subtotal + pajak/service - diskon (${formatIDR(
        computed.toNumber()
      )}) berbeda dengan total (${formatIDR(grand.toNumber())}).`;
    }
  }

  const lowConfidence = data.confidence_score < 0.7;
  const needsManualCheck = !isMathConsistent || lowConfidence;

  if (!discrepancyNote && lowConfidence) {
    discrepancyNote =
      "Tingkat keyakinan pembacaan AI rendah (< 70%), mohon periksa ulang nominal dan kategori.";
  }

  return {
    isMathConsistent,
    needsManualCheck,
    discrepancyNote,
    computedTotal,
  };
}

export function buildReceiptSummaryText(params: {
  merchantName: string | null;
  grandTotal: number | null;
  itemCount: number;
  hasTaxOrService: boolean;
  categoryName: string | null;
}): string {
  const totalText =
    params.grandTotal && params.grandTotal > 0
      ? formatIDR(params.grandTotal)
      : "Nominal belum terbaca";
  const merchantText = params.merchantName || "Merchant tidak dikenal";
  const itemPart =
    params.itemCount > 0
      ? ` (${params.itemCount} item${params.hasTaxOrService ? " + pajak/layanan" : ""})`
      : "";
  const categoryPart = params.categoryName
    ? ` → Kategori: ${params.categoryName}`
    : "";

  return `Pengeluaran ${totalText} di ${merchantText}${itemPart}${categoryPart}.`;
}
