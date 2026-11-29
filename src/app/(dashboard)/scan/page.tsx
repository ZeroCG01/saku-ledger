"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Plus,
  RefreshCw,
  ScanLine,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  apiRequest,
  ApiClientError,
  generateIdempotencyKey,
} from "@/lib/api-client";
import { formatDateTimeID, formatIDR } from "@/lib/format";

interface AccountOption {
  id: string;
  name: string;
  type: string;
  cachedBalance: string;
  isActive: boolean;
}

interface ReceiptItemRecord {
  id: string;
  itemName: string;
  quantity: number;
  unitPrice: string;
  totalPrice: string;
}

interface ReceiptRecord {
  id: string;
  merchantName: string | null;
  transactionDate: string | null;
  subtotal: string | null;
  taxAmount: string | null;
  serviceCharge: string | null;
  discountAmount: string | null;
  extractedTotal: string | null;
  suggestedCategoryId: string | null;
  suggestedCategory?: { id: string; name: string; slug: string } | null;
  confidenceScore: number | null;
  summaryText: string | null;
  needsManualCheck: boolean;
  status: "DRAFT" | "POSTED" | "REJECTED";
  createdAt: string;
  items: ReceiptItemRecord[];
}

interface ScanResponseData {
  receipt: ReceiptRecord;
  fallbackUsed: boolean;
  fallbackReason: string | null;
  isPossibleDuplicate: boolean;
  mathCheck: {
    isMathConsistent: boolean;
    needsManualCheck: boolean;
    discrepancyNote: string | null;
  };
}

export default function ScanReceiptPage() {
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptRecord | null>(null);
  const [scanMeta, setScanMeta] = useState<{
    isPossibleDuplicate: boolean;
    discrepancyNote: string | null;
    fallbackUsed: boolean;
  } | null>(null);

  const [merchantName, setMerchantName] = useState("");
  const [walletId, setWalletId] = useState("");
  const [txDate, setTxDate] = useState("");
  const [description, setDescription] = useState("");
  const [splits, setSplits] = useState<
    Array<{ categoryAccountId: string; amount: string; memo: string }>
  >([]);

  const [scanning, setScanning] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const wallets = accounts.filter(
    (a) => a.type === "ASSET" || a.type === "LIABILITY"
  );
  const expenseCats = accounts.filter((a) => a.type === "EXPENSE");

  const populateReviewForm = useCallback(
    (receipt: ReceiptRecord, allAccounts: AccountOption[]) => {
      const activeWallets = allAccounts.filter(
        (a) => a.isActive && (a.type === "ASSET" || a.type === "LIABILITY")
      );
      const activeExp = allAccounts.filter(
        (a) => a.isActive && a.type === "EXPENSE"
      );

      setActiveReceipt(receipt);
      setMerchantName(receipt.merchantName || "");
      setDescription(
        receipt.merchantName ? `Belanja di ${receipt.merchantName}` : ""
      );
      setWalletId((prev) => prev || activeWallets[0]?.id || "");
      const dt = receipt.transactionDate
        ? new Date(receipt.transactionDate)
        : new Date();
      setTxDate(dt.toISOString().slice(0, 16));
      setSplits([
        {
          categoryAccountId:
            receipt.suggestedCategoryId || activeExp[0]?.id || "",
          amount: receipt.extractedTotal
            ? String(Number(receipt.extractedTotal))
            : "",
          memo: receipt.merchantName || "",
        },
      ]);
    },
    []
  );

  const loadInitial = useCallback(async () => {
    try {
      const [accRes, recRes] = await Promise.all([
        apiRequest<{ data: AccountOption[] }>("/api/v1/accounts"),
        apiRequest<{ data: ReceiptRecord[] }>("/api/v1/receipts?limit=20"),
      ]);
      const activeAccs = accRes.data.filter((a) => a.isActive);
      setAccounts(activeAccs);
      setReceipts(recRes.data);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Gagal memuat data struk"
      );
    }
  }, []);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setSuccess(null);
    setScanning(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await apiRequest<{
        data: ScanResponseData;
        message: string;
      }>("/api/v1/receipts/scan", {
        method: "POST",
        formData,
      });

      setScanMeta({
        isPossibleDuplicate: res.data.isPossibleDuplicate,
        discrepancyNote: res.data.mathCheck.discrepancyNote,
        fallbackUsed: res.data.fallbackUsed,
      });
      populateReviewForm(res.data.receipt, accounts);
      setSuccess(res.message);
      await loadInitial();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memindai gambar struk"
      );
    } finally {
      setScanning(false);
      e.target.value = "";
    }
  }

  async function handleConfirmPost(e: FormEvent) {
    e.preventDefault();
    if (!activeReceipt) return;
    setError(null);
    setSuccess(null);
    setPosting(true);

    try {
      const res = await apiRequest<{ message: string }>(
        `/api/v1/receipts/${activeReceipt.id}/confirm`,
        {
          method: "POST",
          idempotencyKey: generateIdempotencyKey(),
          body: {
            walletAccountId: walletId,
            merchantName,
            description: description || `Struk ${merchantName}`,
            transactionDate: txDate ? new Date(txDate).toISOString() : undefined,
            splits: splits.map((s) => ({
              categoryAccountId: s.categoryAccountId,
              amount: s.amount,
              memo: s.memo || undefined,
            })),
          },
        }
      );

      setSuccess(res.message);
      setActiveReceipt(null);
      setScanMeta(null);
      await loadInitial();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memposting struk ke buku besar"
      );
    } finally {
      setPosting(false);
    }
  }

  async function handleRejectDraft(id: string) {
    setError(null);
    try {
      await apiRequest(`/api/v1/receipts/${id}`, { method: "DELETE" });
      if (activeReceipt?.id === id) {
        setActiveReceipt(null);
        setScanMeta(null);
      }
      await loadInitial();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Gagal membatalkan draft"
      );
    }
  }

  const splitSum = splits.reduce((acc, s) => acc + (Number(s.amount) || 0), 0);

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E2DDD3] pb-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8A6D3B] font-semibold">
          Document Intelligence
        </p>
        <h1 className="font-serif text-3xl font-medium text-[#111315]">
          Smart Receipt Scanner
        </h1>
        <p className="text-sm text-[#575A58]">
          Unggah atau foto struk belanja — Gemini AI otomatis mengekstrak
          merchant, rincian item, total, dan merangkum kategorinya sebelum
          diposting ke buku besar.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {success}
        </div>
      )}

      {/* Upload Box */}
      <div className="border border-dashed border-[#0B4F3A]/45 bg-white p-6 text-center space-y-3">
        <div className="mx-auto w-12 h-12 bg-[#0B4F3A]/10 text-[#0B4F3A] flex items-center justify-center">
          {scanning ? (
            <RefreshCw className="w-6 h-6 animate-spin" />
          ) : (
            <ScanLine className="w-6 h-6" />
          )}
        </div>
        <div className="space-y-1">
          <p className="font-serif text-lg font-semibold text-[#111315]">
            {scanning
              ? "Membaca & meringkas struk dengan Gemini AI..."
              : "Foto atau Unggah Struk Belanja Anda"}
          </p>
          <p className="text-xs text-[#575A58]">
            Format JPG, PNG, atau WebP (maks. 5 MB) • Dilengkapi validasi magic
            bytes & deteksi struk duplikat
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3 pt-1">
          <label className="cursor-pointer inline-flex items-center gap-2 bg-[#0B4F3A] hover:bg-[#073829] text-[#F7F5F0] text-sm font-semibold px-5 py-2.5 transition">
            <Camera className="w-4 h-4" />
            {scanning ? "Memproses..." : "Pilih / Foto Struk"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              disabled={scanning}
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Human-in-the-loop Review Panel */}
      {activeReceipt && activeReceipt.status === "DRAFT" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5 shadow-sm">
          {/* AI Summary Banner */}
          <div className="bg-[#073829] text-[#F7F5F0] p-4 space-y-2 border-l-4 border-[#B08D57]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider font-semibold text-[#E7CFA1]">
                <Sparkles className="w-3.5 h-3.5" />
                Ringkasan Otomatis Struk
              </span>
              {activeReceipt.confidenceScore !== null && (
                <span className="font-mono text-[11px] px-2.5 py-0.5 bg-[#0B4F3A] text-[#F7F5F0]">
                  Keyakinan AI: {Math.round(activeReceipt.confidenceScore * 100)}%
                </span>
              )}
            </div>
            <p className="text-sm leading-relaxed text-white">
              {activeReceipt.summaryText ||
                "Silakan periksa dan lengkapi detail pengeluaran di bawah ini."}
            </p>
          </div>

          {/* Warnings */}
          {(scanMeta?.isPossibleDuplicate ||
            scanMeta?.discrepancyNote ||
            activeReceipt.needsManualCheck) && (
            <div className="space-y-2">
              {scanMeta?.isPossibleDuplicate && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    <strong>Peringatan Duplikasi:</strong> Struk dengan gambar
                    atau detail yang mirip sudah pernah diunggah sebelumnya.
                    Pastikan tidak mencatat ganda.
                  </span>
                </div>
              )}
              {(scanMeta?.discrepancyNote || activeReceipt.needsManualCheck) && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    {scanMeta?.discrepancyNote ||
                      "Perlu pengecekan manual — pastikan nominal & kategori sesuai struk asli."}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Side-by-side Image + Editable Form */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-3">
              <p className="text-xs font-semibold text-slate-600">
                Foto Struk Asli (Storage Privat)
              </p>
              <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-100 max-h-96 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/v1/receipts/${activeReceipt.id}/image`}
                  alt="Preview struk"
                  className="max-h-96 w-auto object-contain"
                />
              </div>

              {activeReceipt.items.length > 0 && (
                <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    Item Terbaca ({activeReceipt.items.length})
                  </p>
                  <div className="space-y-1 max-h-40 overflow-y-auto text-xs">
                    {activeReceipt.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex justify-between gap-2 text-slate-600"
                      >
                        <span className="truncate">
                          {item.quantity}x {item.itemName}
                        </span>
                        <span className="tabular-nums font-medium shrink-0">
                          {formatIDR(item.totalPrice)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <form
              onSubmit={handleConfirmPost}
              className="lg:col-span-7 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">
                    Nama Merchant / Toko
                  </label>
                  <input
                    type="text"
                    required
                    value={merchantName}
                    onChange={(e) => setMerchantName(e.target.value)}
                    placeholder="Contoh: Fore Coffee"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">
                    Tanggal & Waktu Transaksi
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">
                    Dibayar Menggunakan Dompet
                  </label>
                  <select
                    required
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatIDR(w.cachedBalance)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">
                    Deskripsi Jurnal
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Catatan transaksi"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Split Category Mapping */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    Kategori Pengeluaran (Bisa Split Multi-Kategori)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSplits((prev) => [
                        ...prev,
                        {
                          categoryAccountId: expenseCats[0]?.id || "",
                          amount: "",
                          memo: "",
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 hover:text-emerald-700"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Split Kategori
                  </button>
                </div>

                {splits.map((s, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <select
                      required
                      value={s.categoryAccountId}
                      onChange={(e) =>
                        setSplits((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, categoryAccountId: e.target.value }
                              : row
                          )
                        )
                      }
                      className="sm:col-span-6 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {expenseCats.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      required
                      min="1"
                      step="1"
                      placeholder="Nominal (Rp)"
                      value={s.amount}
                      onChange={(e) =>
                        setSplits((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, amount: e.target.value } : row
                          )
                        )
                      }
                      className="sm:col-span-5 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    {splits.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSplits((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="sm:col-span-1 p-2 text-rose-500 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}

                <div className="flex items-center justify-between text-sm bg-slate-50 rounded-xl px-3.5 py-2.5 border border-slate-200">
                  <span className="text-slate-600">Total Diposting ke Ledger</span>
                  <strong className="text-slate-900 tabular-nums">
                    {formatIDR(splitSum)}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => handleRejectDraft(activeReceipt.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <XCircle className="w-4 h-4" />
                  Batalkan Draft
                </button>
                <button
                  type="submit"
                  disabled={posting}
                  className="inline-flex items-center gap-1.5 bg-[#0B4F3A] hover:bg-[#073829] disabled:opacity-50 px-5 py-2 text-sm font-semibold text-[#F7F5F0] transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {posting ? "Memposting..." : "Konfirmasi & Posting ke Ledger"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900">
            Riwayat Scan Struk ({receipts.length})
          </h2>
        </div>

        {receipts.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-400">
            Belum ada struk yang diunggah.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {receipts.map((r) => (
              <div
                key={r.id}
                className="p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        r.status === "POSTED"
                          ? "bg-emerald-100 text-emerald-700"
                          : r.status === "DRAFT"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {r.status}
                    </span>
                    <p className="font-medium text-sm text-slate-900 truncate">
                      {r.merchantName || "Struk Tanpa Nama Merchant"}
                    </p>
                  </div>
                  <p className="text-xs text-slate-500">
                    {r.summaryText || formatDateTimeID(r.createdAt)}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {r.extractedTotal && (
                    <span className="font-semibold text-sm text-slate-900 tabular-nums">
                      {formatIDR(r.extractedTotal)}
                    </span>
                  )}
                  {r.status === "DRAFT" && (
                    <button
                      type="button"
                      onClick={() => populateReviewForm(r, accounts)}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-700"
                    >
                      Tinjau & Posting
                    </button>
                  )}
                  <a
                    href={`/api/v1/receipts/${r.id}/image`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-emerald-600 hover:underline"
                  >
                    Foto
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
