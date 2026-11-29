"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  apiRequest,
  ApiClientError,
  generateIdempotencyKey,
} from "@/lib/api-client";
import {
  formatDateTimeID,
  formatIDR,
  getCurrentMonthParam,
} from "@/lib/format";

interface AccountOption {
  id: string;
  name: string;
  type: "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";
  cachedBalance: string;
  isActive: boolean;
}

interface JournalEntryItem {
  id: string;
  entryType: "EXPENSE" | "INCOME" | "TRANSFER" | "REVERSAL" | "OPENING";
  status: "POSTED" | "REVERSED";
  description: string | null;
  transactionDate: string;
  reversedJournalId: string | null;
  receipt?: { id: string; merchantName: string | null } | null;
  lines: Array<{
    id: string;
    direction: "DEBIT" | "CREDIT";
    amount: string;
    memo: string | null;
    account: { id: string; name: string; type: string };
  }>;
}

type TabMode = "EXPENSE" | "INCOME" | "TRANSFER";

export default function TransactionsPage() {
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [journals, setJournals] = useState<JournalEntryItem[]>([]);
  const [month, setMonth] = useState(getCurrentMonthParam());
  const [tab, setTab] = useState<TabMode>("EXPENSE");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [walletId, setWalletId] = useState("");
  const [toWalletId, setToWalletId] = useState("");
  const [incomeCatId, setIncomeCatId] = useState("");
  const [amount, setAmount] = useState("");
  const [adminFee, setAdminFee] = useState("");
  const [description, setDescription] = useState("");
  const [splits, setSplits] = useState<
    Array<{ categoryAccountId: string; amount: string; memo: string }>
  >([{ categoryAccountId: "", amount: "", memo: "" }]);

  const [pendingIdemKey, setPendingIdemKey] = useState(() =>
    generateIdempotencyKey()
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Reversal modal state
  const [reverseTarget, setReverseTarget] = useState<JournalEntryItem | null>(
    null
  );
  const [reverseReason, setReverseReason] = useState("");
  const [reversePin, setReversePin] = useState("");
  const [reversing, setReversing] = useState(false);

  const loadData = useCallback(async (targetMonth: string) => {
    try {
      const [accRes, txRes] = await Promise.all([
        apiRequest<{ data: AccountOption[] }>("/api/v1/accounts"),
        apiRequest<{ data: { items: JournalEntryItem[] } }>(
          `/api/v1/transactions?month=${encodeURIComponent(targetMonth)}&limit=50`
        ),
      ]);
      const active = accRes.data.filter((a) => a.isActive);
      setAccounts(active);
      setJournals(txRes.data.items);

      const activeWallets = active.filter(
        (a) => a.type === "ASSET" || a.type === "LIABILITY"
      );
      const activeExp = active.filter((a) => a.type === "EXPENSE");
      const activeInc = active.filter((a) => a.type === "INCOME");

      setWalletId((prev) => prev || activeWallets[0]?.id || "");
      setToWalletId((prev) => prev || activeWallets[1]?.id || activeWallets[0]?.id || "");
      setIncomeCatId((prev) => prev || activeInc[0]?.id || "");
      setSplits((prev) =>
        prev.map((s) =>
          s.categoryAccountId
            ? s
            : { ...s, categoryAccountId: activeExp[0]?.id || "" }
        )
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Gagal memuat data transaksi"
      );
    }
  }, []);

  useEffect(() => {
    loadData(month);
  }, [month, loadData]);

  const wallets = accounts.filter(
    (a) => a.type === "ASSET" || a.type === "LIABILITY"
  );
  const expenseCats = accounts.filter((a) => a.type === "EXPENSE");
  const incomeCats = accounts.filter((a) => a.type === "INCOME");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    try {
      if (tab === "EXPENSE") {
        const res = await apiRequest<{ message: string }>(
          "/api/v1/transactions/expense",
          {
            method: "POST",
            idempotencyKey: pendingIdemKey,
            body: {
              walletAccountId: walletId,
              description,
              splits: splits.map((s) => ({
                categoryAccountId: s.categoryAccountId,
                amount: s.amount,
                memo: s.memo || undefined,
              })),
            },
          }
        );
        setSuccess(res.message);
        setDescription("");
        setSplits([
          {
            categoryAccountId: expenseCats[0]?.id || "",
            amount: "",
            memo: "",
          },
        ]);
      } else if (tab === "INCOME") {
        const res = await apiRequest<{ message: string }>(
          "/api/v1/transactions/income",
          {
            method: "POST",
            idempotencyKey: pendingIdemKey,
            body: {
              walletAccountId: walletId,
              incomeAccountId: incomeCatId,
              amount,
              description,
            },
          }
        );
        setSuccess(res.message);
        setAmount("");
        setDescription("");
      } else {
        const res = await apiRequest<{ message: string }>(
          "/api/v1/transactions/transfer",
          {
            method: "POST",
            idempotencyKey: pendingIdemKey,
            body: {
              fromWalletAccountId: walletId,
              toWalletAccountId: toWalletId,
              amount,
              adminFee: adminFee || undefined,
              description,
            },
          }
        );
        setSuccess(res.message);
        setAmount("");
        setAdminFee("");
        setDescription("");
      }

      setPendingIdemKey(generateIdempotencyKey());
      await loadData(month);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Gagal mencatat transaksi"
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmReverse(e: FormEvent) {
    e.preventDefault();
    if (!reverseTarget) return;
    setReversing(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/v1/transactions/${reverseTarget.id}/reverse`,
        {
          method: "POST",
          idempotencyKey: generateIdempotencyKey(),
          body: {
            reason: reverseReason || undefined,
            pin: reversePin || undefined,
          },
        }
      );
      setSuccess(res.message);
      setReverseTarget(null);
      setReverseReason("");
      setReversePin("");
      await loadData(month);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Gagal melakukan reversal"
      );
    } finally {
      setReversing(false);
    }
  }

  function getJournalTotal(j: JournalEntryItem): number {
    return j.lines
      .filter((l) => l.direction === "DEBIT")
      .reduce((acc, l) => acc + Number(l.amount), 0);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E2DDD3] pb-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8A6D3B] font-semibold">
            General Ledger
          </p>
          <h1 className="font-serif text-3xl font-medium text-[#111315]">
            Ledger & Mutasi Transaksi
          </h1>
          <p className="text-sm text-[#575A58]">
            Buku besar double-entry immutable — mendukung split kategori,
            transfer + biaya admin, idempotency, dan reversal.
          </p>
        </div>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="border border-[#D8D1C4] bg-white px-3 py-2 text-sm font-medium text-[#111315]"
        />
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

      {/* Composer */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-3">
          {(
            [
              { id: "EXPENSE", label: "Pengeluaran", icon: ArrowUpRight },
              { id: "INCOME", label: "Pemasukan", icon: ArrowDownLeft },
              { id: "TRANSFER", label: "Transfer Dompet", icon: ArrowLeftRight },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setPendingIdemKey(generateIdempotencyKey());
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold transition ${
                  tab === item.id
                    ? "bg-[#073829] text-[#F7F5F0]"
                    : "bg-[#F7F5F0] text-[#575A58] hover:bg-[#EFEBE2]"
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">
                {tab === "INCOME"
                  ? "Dompet Tujuan"
                  : tab === "TRANSFER"
                  ? "Dompet Asal"
                  : "Dompet Sumber"}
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

            {tab === "INCOME" && (
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600">
                  Kategori Pemasukan
                </label>
                <select
                  required
                  value={incomeCatId}
                  onChange={(e) => setIncomeCatId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {incomeCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {tab === "TRANSFER" && (
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600">
                  Dompet Tujuan
                </label>
                <select
                  required
                  value={toWalletId}
                  onChange={(e) => setToWalletId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatIDR(w.cachedBalance)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1 md:col-span-2">
              <label className="text-xs font-medium text-slate-600">
                Deskripsi Transaksi
              </label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  tab === "EXPENSE"
                    ? "Contoh: Makan siang Warteg / Belanja Indomaret"
                    : tab === "INCOME"
                    ? "Contoh: Gaji Bulan November"
                    : "Contoh: Top up GoPay dari BCA"
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {tab === "EXPENSE" ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Rincian Kategori Pengeluaran (Mendukung Split Multi-Kategori)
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
                  Tambah Split Kategori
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
                    className="sm:col-span-5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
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
                    className="sm:col-span-3 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />

                  <input
                    type="text"
                    placeholder="Catatan item (opsional)"
                    value={s.memo}
                    onChange={(e) =>
                      setSplits((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, memo: e.target.value } : row
                        )
                      )
                    }
                    className="sm:col-span-3 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />

                  {splits.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSplits((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="sm:col-span-1 p-2 text-rose-500 hover:bg-rose-50 rounded-lg justify-self-end"
                      aria-label="Hapus baris"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600">
                  Nominal (Rp)
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="100000"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {tab === "TRANSFER" && (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">
                    Biaya Admin Bank (Rp, opsional — mis. 2500 BI-FAST)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={adminFee}
                    onChange={(e) => setAdminFee(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <span className="text-[11px] font-mono text-slate-400">
              Idempotency-Key: {pendingIdemKey.slice(0, 18)}…
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="bg-[#0B4F3A] hover:bg-[#073829] disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-[#F7F5F0] transition"
            >
              {submitting ? "Memposting ke Ledger..." : "Posting Transaksi"}
            </button>
          </div>
        </form>
      </div>

      {/* Ledger History */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">
            Riwayat Jurnal Buku Besar ({journals.length})
          </h2>
          <span className="text-xs text-slate-400">
            Klik baris untuk inspeksi Debit / Kredit
          </span>
        </div>

        {journals.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-400">
            Belum ada transaksi pada bulan {month}.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {journals.map((j) => {
              const isOpen = expandedId === j.id;
              const total = getJournalTotal(j);
              return (
                <div key={j.id} className="p-4 hover:bg-slate-50/70 transition">
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 cursor-pointer"
                    onClick={() => setExpandedId(isOpen ? null : j.id)}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            j.entryType === "INCOME"
                              ? "bg-emerald-100 text-emerald-700"
                              : j.entryType === "EXPENSE"
                              ? "bg-rose-100 text-rose-700"
                              : j.entryType === "TRANSFER"
                              ? "bg-sky-100 text-sky-700"
                              : j.entryType === "REVERSAL"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {j.entryType}
                        </span>
                        {j.status === "REVERSED" && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 line-through">
                            REVERSED
                          </span>
                        )}
                        <p className="font-medium text-sm text-slate-900 truncate">
                          {j.description || "(Tanpa deskripsi)"}
                        </p>
                      </div>
                      <p className="text-xs text-slate-400">
                        {formatDateTimeID(j.transactionDate)} • {j.lines.length}{" "}
                        baris jurnal
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <p className="font-semibold text-sm text-slate-900 tabular-nums">
                        {formatIDR(total)}
                      </p>
                      {j.status === "POSTED" && j.entryType !== "REVERSAL" && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setReverseTarget(j);
                          }}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Reverse
                        </button>
                      )}
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </div>

                  {isOpen && (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-left text-slate-400 border-b border-slate-100">
                              <th className="py-1.5 font-medium">Akun</th>
                              <th className="py-1.5 font-medium">Tipe</th>
                              <th className="py-1.5 font-medium text-right">
                                Debit
                              </th>
                              <th className="py-1.5 font-medium text-right">
                                Kredit
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50">
                            {j.lines.map((line) => (
                              <tr key={line.id}>
                                <td className="py-1.5 font-medium text-slate-700">
                                  {line.account.name}
                                  {line.memo && (
                                    <span className="text-slate-400 font-normal">
                                      {" "}
                                      — {line.memo}
                                    </span>
                                  )}
                                </td>
                                <td className="py-1.5 text-slate-400">
                                  {line.account.type}
                                </td>
                                <td className="py-1.5 text-right tabular-nums text-emerald-700 font-medium">
                                  {line.direction === "DEBIT"
                                    ? formatIDR(line.amount)
                                    : "-"}
                                </td>
                                <td className="py-1.5 text-right tabular-nums text-rose-700 font-medium">
                                  {line.direction === "CREDIT"
                                    ? formatIDR(line.amount)
                                    : "-"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {j.receipt && (
                        <div className="pt-1">
                          <a
                            href={`/api/v1/receipts/${j.receipt.id}/image`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-medium text-emerald-600 hover:underline"
                          >
                            Lihat Bukti Foto Struk ({j.receipt.merchantName || "Struk"}) →
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reversal Modal */}
      {reverseTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmReverse}
            className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-slate-900">
              Konfirmasi Reversal Transaksi
            </h3>
            <p className="text-xs text-slate-600">
              Sesuai prinsip <em>Immutable Ledger</em>, transaksi asli tidak akan
              dihapus. Sistem akan membuat jurnal pembalik otomatis untuk{" "}
              <strong>{reverseTarget.description}</strong>.
            </p>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">
                Alasan Pembatalan
              </label>
              <input
                type="text"
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder="Contoh: Salah nominal / salah dompet"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">
                PIN Transaksi 6 Digit (wajib jika PIN diaktifkan)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={reversePin}
                onChange={(e) => setReversePin(e.target.value)}
                placeholder="••••••"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tracking-widest"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={reversing}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold"
              >
                {reversing ? "Memproses..." : "Buat Jurnal Reversal"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
