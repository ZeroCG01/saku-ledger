import Decimal from "decimal.js";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/prisma";
import { writeAuditLog } from "@/server/audit/audit.service";
import { recordExpense } from "@/server/ledger/ledger.service";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/server/lib/errors";
import { RequestContext } from "@/server/lib/request-context";
import {
  readPrivateReceiptFile,
  savePrivateReceiptFile,
} from "./file-security";
import { extractReceiptWithGemini } from "./receipt-extractor.service";
import {
  buildReceiptSummaryText,
  validateReceiptMath,
} from "./receipt-validator";

const receiptInclude = {
  items: true,
  suggestedCategory: {
    select: { id: true, name: true, slug: true },
  },
  journalEntry: {
    select: { id: true, status: true, transactionDate: true, description: true },
  },
} satisfies Prisma.ReceiptInclude;

function parseSafeDate(raw: string | null): Date | null {
  if (!raw) return null;
  const dt = new Date(raw);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export async function scanReceipt(params: {
  userId: string;
  fileBuffer: Buffer;
  ctx: RequestContext;
}) {
  // 1. Validasi magic bytes, ukuran, SHA-256 & simpan file ke storage privat
  const saved = await savePrivateReceiptFile(params.userId, params.fileBuffer);

  // 2. Ambil daftar kategori EXPENSE milik user untuk auto-categorization
  const expenseCategories = await prisma.account.findMany({
    where: {
      userId: params.userId,
      type: "EXPENSE",
      isActive: true,
    },
    select: { id: true, name: true, slug: true },
  });

  // 3. Cek duplikasi berbasis file hash (exact duplicate)
  const existingByHash = await prisma.receipt.findFirst({
    where: {
      userId: params.userId,
      fileHash: saved.fileHash,
      status: { in: ["DRAFT", "POSTED"] },
    },
    select: { id: true, merchantName: true, extractedTotal: true, status: true },
  });

  // 4. Ekstraksi struk dengan Gemini Vision API (+ graceful fallback)
  const aiResult = await extractReceiptWithGemini({
    imageBuffer: params.fileBuffer,
    mimeType: saved.mimeType,
    categories: expenseCategories,
    requestId: params.ctx.requestId,
  });

  const ext = aiResult.extraction;
  const matchedCategory =
    expenseCategories.find((c) => c.slug === ext.suggested_category_slug) ??
    expenseCategories.find((c) => c.slug === "expense-other") ??
    expenseCategories[0] ??
    null;

  const mathCheck = validateReceiptMath(ext);
  const parsedDate = parseSafeDate(ext.transaction_date);

  // 5. Cek duplikasi heuristik (merchant + grand_total + tanggal sama)
  let existingByHeuristic: { id: string } | null = null;
  if (!existingByHash && ext.merchant_name && ext.grand_total && parsedDate) {
    const startOfDay = new Date(parsedDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(parsedDate);
    endOfDay.setHours(23, 59, 59, 999);

    existingByHeuristic = await prisma.receipt.findFirst({
      where: {
        userId: params.userId,
        status: "POSTED",
        merchantName: { equals: ext.merchant_name, mode: "insensitive" },
        extractedTotal: new Decimal(ext.grand_total).toFixed(2),
        transactionDate: { gte: startOfDay, lte: endOfDay },
      },
      select: { id: true },
    });
  }

  const isPossibleDuplicate = Boolean(existingByHash || existingByHeuristic);
  const summaryText =
    ext.summary_text ||
    buildReceiptSummaryText({
      merchantName: ext.merchant_name,
      grandTotal: ext.grand_total,
      itemCount: ext.items.length,
      hasTaxOrService: Boolean(
        (ext.tax_amount ?? 0) > 0 || (ext.service_charge ?? 0) > 0
      ),
      categoryName: matchedCategory?.name ?? null,
    });

  // 6. Simpan DRAFT receipt + line items ke database
  const receipt = await prisma.receipt.create({
    data: {
      userId: params.userId,
      filePath: saved.relativePath,
      fileHash: saved.fileHash,
      mimeType: saved.mimeType,
      merchantName: ext.merchant_name,
      transactionDate: parsedDate,
      subtotal:
        ext.subtotal !== null ? new Decimal(ext.subtotal).toFixed(2) : null,
      taxAmount:
        ext.tax_amount !== null ? new Decimal(ext.tax_amount).toFixed(2) : null,
      serviceCharge:
        ext.service_charge !== null
          ? new Decimal(ext.service_charge).toFixed(2)
          : null,
      discountAmount:
        ext.discount_amount !== null
          ? new Decimal(ext.discount_amount).toFixed(2)
          : null,
      extractedTotal:
        ext.grand_total !== null
          ? new Decimal(ext.grand_total).toFixed(2)
          : null,
      suggestedCategoryId: matchedCategory?.id ?? null,
      confidenceScore: ext.confidence_score,
      summaryText,
      needsManualCheck: aiResult.fallbackUsed || mathCheck.needsManualCheck,
      status: "DRAFT",
      rawExtraction: ext as Prisma.InputJsonValue,
      items: {
        create: ext.items.map((item) => ({
          itemName: item.name,
          quantity: item.qty,
          unitPrice: new Decimal(item.unit_price).toFixed(2),
          totalPrice: new Decimal(item.total_price).toFixed(2),
        })),
      },
    },
    include: receiptInclude,
  });

  await writeAuditLog({
    userId: params.userId,
    action: "RECEIPT_SCANNED",
    entityType: "RECEIPT",
    entityId: receipt.id,
    metadata: {
      merchantName: receipt.merchantName,
      extractedTotal: receipt.extractedTotal?.toString() ?? null,
      confidenceScore: receipt.confidenceScore,
      fallbackUsed: aiResult.fallbackUsed,
      fallbackReason: aiResult.fallbackReason ?? null,
      isPossibleDuplicate,
    },
    ipAddress: params.ctx.ipAddress,
    userAgent: params.ctx.userAgent,
  });

  return {
    receipt,
    fallbackUsed: aiResult.fallbackUsed,
    fallbackReason: aiResult.fallbackReason ?? null,
    isPossibleDuplicate,
    duplicateReceiptId: existingByHash?.id ?? existingByHeuristic?.id ?? null,
    mathCheck,
  };
}

export async function listReceipts(userId: string, limit = 25) {
  return prisma.receipt.findMany({
    where: { userId },
    include: receiptInclude,
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 100),
  });
}

export async function getReceiptById(userId: string, receiptId: string) {
  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, userId },
    include: receiptInclude,
  });
  if (!receipt) {
    throw new NotFoundError("Struk tidak ditemukan");
  }
  return receipt;
}

export async function getReceiptImageBuffer(userId: string, receiptId: string) {
  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, userId },
    select: { filePath: true, mimeType: true },
  });
  if (!receipt) {
    throw new NotFoundError("Gambar struk tidak ditemukan");
  }
  const buffer = await readPrivateReceiptFile(receipt.filePath);
  return { buffer, mimeType: receipt.mimeType };
}

/**
 * Human-in-the-loop confirmation:
 * Setelah user memverifikasi / mengedit hasil bacaan struk & memilih dompet,
 * transaksi diposting ke Core Double-Entry Ledger Engine (mendukung split kategori).
 */
export async function confirmReceiptToLedger(params: {
  userId: string;
  receiptId: string;
  idempotencyKey: string;
  walletAccountId: string;
  merchantName: string;
  description?: string;
  transactionDate: Date;
  splits: Array<{
    categoryAccountId: string;
    amount: string | number;
    memo?: string;
  }>;
  ctx: RequestContext;
}) {
  const receipt = await prisma.receipt.findFirst({
    where: { id: params.receiptId, userId: params.userId },
  });

  if (!receipt) {
    throw new NotFoundError("Struk tidak ditemukan");
  }
  if (receipt.status === "POSTED") {
    throw new ConflictError("Struk ini sudah pernah diposting ke buku besar");
  }
  if (receipt.status === "REJECTED") {
    throw new ValidationError("Struk yang sudah ditolak tidak dapat diposting");
  }

  let total = new Decimal(0);
  for (const s of params.splits) {
    total = total.plus(new Decimal(s.amount));
  }

  const description =
    params.description?.trim() || `Struk ${params.merchantName.trim()}`;

  const ledgerResult = await recordExpense({
    userId: params.userId,
    idempotencyKey: params.idempotencyKey,
    walletAccountId: params.walletAccountId,
    description,
    transactionDate: params.transactionDate,
    splits: params.splits,
    ctx: params.ctx,
  });

  const primaryCategoryId = params.splits[0]?.categoryAccountId ?? null;
  const primaryCategory = primaryCategoryId
    ? await prisma.account.findUnique({
        where: { id: primaryCategoryId },
        select: { name: true },
      })
    : null;

  const updatedReceipt = await prisma.receipt.update({
    where: { id: receipt.id },
    data: {
      merchantName: params.merchantName.trim(),
      transactionDate: params.transactionDate,
      extractedTotal: total.toFixed(2),
      suggestedCategoryId: primaryCategoryId,
      journalEntryId: ledgerResult.entry.id,
      status: "POSTED",
      needsManualCheck: false,
      summaryText: buildReceiptSummaryText({
        merchantName: params.merchantName.trim(),
        grandTotal: total.toNumber(),
        itemCount: params.splits.length,
        hasTaxOrService: false,
        categoryName:
          params.splits.length > 1
            ? `${primaryCategory?.name ?? "Multi"} (+${params.splits.length - 1} kategori)`
            : (primaryCategory?.name ?? null),
      }),
    },
    include: receiptInclude,
  });

  await writeAuditLog({
    userId: params.userId,
    action: "RECEIPT_CONFIRMED_POSTED",
    entityType: "RECEIPT",
    entityId: updatedReceipt.id,
    metadata: {
      journalEntryId: ledgerResult.entry.id,
      merchantName: updatedReceipt.merchantName,
      total: total.toFixed(2),
      splitCount: params.splits.length,
    },
    ipAddress: params.ctx.ipAddress,
    userAgent: params.ctx.userAgent,
  });

  return {
    receipt: updatedReceipt,
    journalEntry: ledgerResult.entry,
    idempotentReplay: ledgerResult.idempotentReplay,
  };
}

export async function rejectReceipt(
  userId: string,
  receiptId: string,
  ctx: RequestContext
) {
  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, userId },
  });
  if (!receipt) {
    throw new NotFoundError("Struk tidak ditemukan");
  }
  if (receipt.status === "POSTED") {
    throw new ConflictError(
      "Struk yang sudah diposting tidak bisa dihapus. Gunakan fitur Reversal pada transaksi."
    );
  }

  const updated = await prisma.receipt.update({
    where: { id: receipt.id },
    data: { status: "REJECTED" },
  });

  await writeAuditLog({
    userId,
    action: "RECEIPT_REJECTED",
    entityType: "RECEIPT",
    entityId: receipt.id,
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
  });

  return updated;
}
