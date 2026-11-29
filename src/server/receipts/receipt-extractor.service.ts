import { GoogleGenAI } from "@google/genai";
import { logger } from "@/server/lib/logger";
import { AllowedReceiptMime } from "./file-security";
import {
  RawReceiptExtraction,
  rawReceiptExtractionSchema,
} from "./receipt-validator";

export type ExtractionFallbackReason =
  | "API_KEY_MISSING"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "PROVIDER_ERROR"
  | "PARSE_ERROR";

export interface ReceiptExtractionResult {
  extraction: RawReceiptExtraction;
  fallbackUsed: boolean;
  fallbackReason?: ExtractionFallbackReason;
}

export interface ExpenseCategoryOption {
  id: string;
  name: string;
  slug: string;
}

const RECEIPT_JSON_SCHEMA = {
  type: "object",
  properties: {
    merchant_name: {
      type: ["string", "null"],
      description: "Nama toko/restoran/merchant pada struk",
    },
    transaction_date: {
      type: ["string", "null"],
      description: "Tanggal transaksi format ISO 8601 (YYYY-MM-DDTHH:mm:ss+07:00) jika terbaca, atau null",
    },
    currency: {
      type: "string",
      description: "Kode mata uang 3 huruf, default IDR",
    },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          qty: { type: "integer" },
          unit_price: { type: "number" },
          total_price: { type: "number" },
        },
        required: ["name", "qty", "unit_price", "total_price"],
      },
    },
    subtotal: { type: ["number", "null"] },
    tax_amount: { type: ["number", "null"] },
    service_charge: { type: ["number", "null"] },
    discount_amount: { type: ["number", "null"] },
    grand_total: { type: ["number", "null"] },
    suggested_category_slug: {
      type: ["string", "null"],
      description: "Salah satu slug kategori pengeluaran yang paling cocok dari daftar yang diberikan",
    },
    confidence_score: {
      type: "number",
      description: "Skor keyakinan 0.0 sampai 1.0",
    },
    summary_text: {
      type: ["string", "null"],
      description: "Ringkasan 1 kalimat bahasa Indonesia tentang pengeluaran dan kategorinya",
    },
  },
  required: [
    "merchant_name",
    "transaction_date",
    "currency",
    "items",
    "subtotal",
    "tax_amount",
    "service_charge",
    "discount_amount",
    "grand_total",
    "suggested_category_slug",
    "confidence_score",
    "summary_text",
  ],
};

function createEmptyExtraction(reasonMessage: string): RawReceiptExtraction {
  return {
    merchant_name: null,
    transaction_date: null,
    currency: "IDR",
    items: [],
    subtotal: null,
    tax_amount: null,
    service_charge: null,
    discount_amount: null,
    grand_total: null,
    suggested_category_slug: "expense-other",
    confidence_score: 0,
    summary_text: reasonMessage,
  };
}

function extractTextFromInteraction(interaction: unknown): string | null {
  if (!interaction || typeof interaction !== "object") {
    return null;
  }

  const record = interaction as {
    output_text?: unknown;
    outputs?: Array<{ type?: string; text?: string }>;
  };

  if (typeof record.output_text === "string" && record.output_text.trim()) {
    return record.output_text.trim();
  }

  if (Array.isArray(record.outputs)) {
    const joined = record.outputs
      .filter((item) => item?.type === "text" && typeof item.text === "string")
      .map((item) => item.text as string)
      .join("")
      .trim();
    if (joined) {
      return joined;
    }
  }

  return null;
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

/**
 * Mengekstrak struk belanja Indonesia menggunakan Gemini API (@google/genai)
 * dengan Structured JSON Output + timeout + graceful fallback.
 */
export async function extractReceiptWithGemini(params: {
  imageBuffer: Buffer;
  mimeType: AllowedReceiptMime;
  categories: ExpenseCategoryOption[];
  requestId: string;
}): Promise<ReceiptExtractionResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    logger.warn("GEMINI_API_KEY tidak tersedia, menggunakan fallback manual", {
      requestId: params.requestId,
    });
    return {
      extraction: createEmptyExtraction(
        "Gemini API belum dikonfigurasi. Gambar struk tersimpan — silakan isi nominal & kategori secara manual."
      ),
      fallbackUsed: true,
      fallbackReason: "API_KEY_MISSING",
    };
  }

  const primaryModel = process.env.GEMINI_MODEL?.trim() || "gemini-4-hydrogen";
  const modelCandidates = Array.from(
    new Set([primaryModel, "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"])
  );

  const categoryListText = params.categories
    .map((c) => `- ${c.slug} (${c.name})`)
    .join("\n");

  const prompt = [
    "Anda adalah asisten ekstraksi struk keuangan Indonesia yang sangat akurat.",
    "Baca foto struk ini dan ekstrak seluruh data transaksi ke JSON sesuai skema.",
    "Aturan penting:",
    "1. Semua angka dalam satuan penuh tanpa pemisah ribuan (contoh: 67100 bukan 67.100).",
    "2. Perhatikan istilah struk Indonesia: PPN/PB1/Tax -> tax_amount, Service/SC -> service_charge, Disc/Potongan/Promo -> discount_amount (angka positif).",
    "3. Pilih 'suggested_category_slug' PERSIS dari daftar slug kategori berikut:",
    categoryListText,
    "4. Tulis 'summary_text' ringkas 1 kalimat bahasa Indonesia, contoh: 'Pengeluaran Rp67.100 di Fore Coffee (2 item + pajak) masuk kategori Makanan & Minuman.'",
    "5. Jika struk buram atau sebagian tidak terbaca, turunkan 'confidence_score' (< 0.7) dan isi null untuk field yang tidak pasti.",
  ].join("\n");

  const base64Image = params.imageBuffer.toString("base64");
  const ai = new GoogleGenAI({ apiKey });
  const timeoutMs = 15_000;

  let lastError: unknown = null;

  for (const model of modelCandidates) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("GEMINI_TIMEOUT")), timeoutMs);
      });

      const interactionPromise = ai.interactions.create({
        model,
        store: false,
        input: [
          {
            type: "text",
            text: prompt,
          },
          {
            type: "image",
            data: base64Image,
            mime_type: params.mimeType,
          },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: RECEIPT_JSON_SCHEMA,
        },
      });

      const interaction = await Promise.race([
        interactionPromise,
        timeoutPromise,
      ]);
      if (timer) clearTimeout(timer);

      const rawText = extractTextFromInteraction(interaction);
      if (!rawText) {
        lastError = new Error("EMPTY_AI_RESPONSE");
        continue;
      }

      const parsedJson = JSON.parse(stripMarkdownFences(rawText));
      const validated = rawReceiptExtractionSchema.parse(parsedJson);

      return {
        extraction: validated,
        fallbackUsed: false,
      };
    } catch (error) {
      if (timer) clearTimeout(timer);
      lastError = error;
      logger.warn("Gemini model attempt failed, trying fallback model if available", {
        requestId: params.requestId,
        model,
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const message =
    lastError instanceof Error ? lastError.message : String(lastError ?? "");
  let fallbackReason: ExtractionFallbackReason = "PROVIDER_ERROR";
  let userMessage =
    "Pembacaan otomatis sedang terkendala. Gambar struk tersimpan — silakan isi nominal & kategori secara manual.";

  if (message === "GEMINI_TIMEOUT") {
    fallbackReason = "TIMEOUT";
    userMessage =
      "Pembacaan struk melebihi batas waktu. Gambar tersimpan — silakan lengkapi detail secara manual.";
  } else if (
    message.includes("429") ||
    message.toLowerCase().includes("quota")
  ) {
    fallbackReason = "RATE_LIMITED";
    userMessage =
      "Kuota gratis Gemini API sedang penuh sementara. Gambar tersimpan — silakan input manual.";
  } else if (lastError instanceof SyntaxError || message === "EMPTY_AI_RESPONSE") {
    fallbackReason = "PARSE_ERROR";
  }

  logger.warn("All Gemini receipt extraction models failed, using manual fallback", {
    requestId: params.requestId,
    fallbackReason,
    errorMessage: message,
  });

  return {
    extraction: createEmptyExtraction(userMessage),
    fallbackUsed: true,
    fallbackReason,
  };
}
