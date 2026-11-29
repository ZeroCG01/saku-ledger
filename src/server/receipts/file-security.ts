import { createHash, randomUUID } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { ValidationError } from "@/server/lib/errors";

export const MAX_RECEIPT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export type AllowedReceiptMime = "image/jpeg" | "image/png" | "image/webp";

const MIME_TO_EXT: Record<AllowedReceiptMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Validasi magic bytes (file signature asli) agar file berbahaya yang hanya diganti
 * ekstensinya tidak bisa lolos ke storage maupun AI parser.
 */
export function detectImageMimeFromMagicBytes(
  buffer: Buffer
): AllowedReceiptMime | null {
  if (buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  const riff = buffer.subarray(0, 4).toString("ascii");
  const webp = buffer.subarray(8, 12).toString("ascii");
  if (riff === "RIFF" && webp === "WEBP") {
    return "image/webp";
  }

  return null;
}

export function computeSha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function getStorageRoot(): string {
  const configured = process.env.RECEIPT_STORAGE_DIR || "./storage/receipts";
  return path.resolve(process.cwd(), configured);
}

export async function savePrivateReceiptFile(
  userId: string,
  buffer: Buffer
): Promise<{
  relativePath: string;
  mimeType: AllowedReceiptMime;
  fileHash: string;
}> {
  if (buffer.length === 0) {
    throw new ValidationError("File struk kosong");
  }
  if (buffer.length > MAX_RECEIPT_FILE_BYTES) {
    throw new ValidationError("Ukuran file struk maksimal 5 MB");
  }

  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    throw new ValidationError(
      "Format gambar tidak didukung. Unggah foto JPG, PNG, atau WebP yang valid."
    );
  }

  const fileHash = computeSha256(buffer);
  const ext = MIME_TO_EXT[detectedMime];
  const safeUserId = userId.replace(/[^a-zA-Z0-9-]/g, "");
  const fileName = `${randomUUID()}.${ext}`;

  const root = getStorageRoot();
  const userDir = path.join(root, safeUserId);
  await mkdir(userDir, { recursive: true });

  const fullPath = path.resolve(userDir, fileName);
  if (!fullPath.startsWith(root)) {
    throw new ValidationError("Path penyimpanan tidak valid");
  }

  await writeFile(fullPath, buffer);

  return {
    relativePath: path.join(safeUserId, fileName),
    mimeType: detectedMime,
    fileHash,
  };
}

export async function readPrivateReceiptFile(
  relativePath: string
): Promise<Buffer> {
  const root = getStorageRoot();
  const fullPath = path.resolve(root, relativePath);
  if (!fullPath.startsWith(root)) {
    throw new ValidationError("Akses file tidak diizinkan");
  }
  return readFile(fullPath);
}
