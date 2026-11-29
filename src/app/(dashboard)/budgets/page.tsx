"use client";

import { useCallback, useEffect, useState } from "react";
import { PiggyBank, Save } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { formatIDR, getCurrentMonthParam } from "@/lib/format";

interface BudgetItem {
  budgetId: string | null;
  categoryAccountId: string;
  categoryName: string;
  categorySlug: string;
  periodMonth: string;
  limitAmount: number | null;
  spentAmount: number;
  remainingAmount: number | null;
  usagePct: number;
  status: "UNSET" | "SAFE" | "WARNING" | "OVERBUDGET";
}

interface BudgetResponse {
  month: string;
  totalBudgetLimit: number;
  totalSpentOnBudgeted: number;
  items: BudgetItem[];
}

export default function BudgetsPage() {
  const [month, setMonth] = useState(getCurrentMonthParam());
  const [data, setData] = useState<BudgetResponse | null>(null);
  const [draftLimits, setDraftLimits] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadBudgets = useCallback(async (targetMonth: string) => {
    setError(null);
    try {
      const res = await apiRequest<{ data: BudgetResponse }>(
        `/api/v1/budgets?month=${encodeURIComponent(targetMonth)}`
      );
      setData(res.data);
      const nextDrafts: Record<string, string> = {};
      for (const item of res.data.items) {
        nextDrafts[item.categoryAccountId] =
          item.limitAmount !== null ? String(item.limitAmount) : "";
      }
      setDraftLimits(nextDrafts);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Gagal memuat data budget"
      );
    }
  }, []);

  useEffect(() => {
    loadBudgets(month);
  }, [month, loadBudgets]);

  async function handleSave(categoryAccountId: string) {
    const val = draftLimits[categoryAccountId];
    if (val === undefined || val === "") return;
    setSavingId(categoryAccountId);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest("/api/v1/budgets", {
        method: "PUT",
        body: {
          categoryAccountId,
          periodMonth: month,
          limitAmount: val,
        },
      });
      setSuccess("Batas budget berhasil diperbarui");
      await loadBudgets(month);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Gagal menyimpan budget"
      );
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E2DDD3] pb-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8A6D3B] font-semibold">
            Monthly Controls
          </p>
          <h1 className="font-serif text-3xl font-medium text-[#111315]">
            Budget Bulanan
          </h1>
          <p className="text-sm text-[#575A58]">
            Atur batas pengeluaran per kategori — warna otomatis berubah saat
            mendekati 75% (Peringatan) atau ≥ 100% (Overbudget).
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

      {data && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <PiggyBank className="w-4 h-4 text-emerald-600" />
                Total Anggaran Ditetapkan ({data.month})
              </p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">
                {formatIDR(data.totalBudgetLimit)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
              <p className="text-xs text-slate-500">
                Realisasi pada Kategori Beranggaran
              </p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">
                {formatIDR(data.totalSpentOnBudgeted)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
            {data.items.map((item) => {
              const barPct = Math.min(item.usagePct, 100);
              const barColor =
                item.status === "OVERBUDGET"
                  ? "bg-rose-600"
                  : item.status === "WARNING"
                  ? "bg-amber-500"
                  : "bg-emerald-500";
              const badgeStyle =
                item.status === "OVERBUDGET"
                  ? "bg-rose-100 text-rose-700"
                  : item.status === "WARNING"
                  ? "bg-amber-100 text-amber-800"
                  : item.status === "SAFE"
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-100 text-slate-500";

              return (
                <div key={item.categoryAccountId} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-sm text-slate-900">
                          {item.categoryName}
                        </p>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${badgeStyle}`}
                        >
                          {item.status === "UNSET"
                            ? "BELUM DIATUR"
                            : `${item.status} (${item.usagePct}%)`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        Terpakai: <strong>{formatIDR(item.spentAmount)}</strong>
                        {item.limitAmount !== null && item.remainingAmount !== null && (
                          <>
                            {" "}
                            • Sisa:{" "}
                            <strong
                              className={
                                item.remainingAmount < 0
                                  ? "text-rose-600"
                                  : "text-emerald-700"
                              }
                            >
                              {formatIDR(item.remainingAmount)}
                            </strong>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="10000"
                        placeholder="Batas Rp"
                        value={draftLimits[item.categoryAccountId] ?? ""}
                        onChange={(e) =>
                          setDraftLimits((prev) => ({
                            ...prev,
                            [item.categoryAccountId]: e.target.value,
                          }))
                        }
                        className="w-36 rounded-xl border border-slate-300 px-3 py-1.5 text-sm tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={savingId === item.categoryAccountId}
                        onClick={() => handleSave(item.categoryAccountId)}
                        className="inline-flex items-center gap-1 rounded-xl bg-slate-900 hover:bg-slate-700 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Simpan
                      </button>
                    </div>
                  </div>

                  {item.limitAmount !== null && item.limitAmount > 0 && (
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
