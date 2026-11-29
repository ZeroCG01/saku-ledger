"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import {
  Download,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wallet,
  AlertTriangle,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  formatCompactIDR,
  formatIDR,
  getCurrentMonthParam,
} from "@/lib/format";

interface SummaryData {
  month: string;
  prevMonth: string;
  netWorth: number;
  totalAssets: number;
  totalLiabilities: number;
  totalIncome: number;
  totalExpense: number;
  netCashflow: number;
  momIncomeChangePct: number | null;
  momExpenseChangePct: number | null;
  wallets: Array<{
    id: string;
    name: string;
    type: string;
    cachedBalance: number;
    creditLimit: number;
  }>;
  categoryBreakdown: Array<{
    accountId: string;
    name: string;
    slug: string;
    amount: number;
    percentage: number;
  }>;
  dailyTrend: Array<{
    date: string;
    day: string;
    income: number;
    expense: number;
  }>;
  topMerchants: Array<{
    name: string;
    amount: number;
    count: number;
  }>;
}

interface ReconcileReport {
  isHealthy: boolean;
  isLedgerBalanced: boolean;
  checkedAccounts: number;
  totalDebit: string;
  totalCredit: string;
  discrepancies: Array<{ accountName: string; difference: string }>;
  checkedAt: string;
}

const CHART_COLORS = [
  "#0B4F3A",
  "#B08D57",
  "#1E3A5F",
  "#8F2D2D",
  "#4A6B5D",
  "#8A6D3B",
  "#2F4858",
  "#6B5B7B",
];

export default function DashboardPage() {
  const [month, setMonth] = useState(getCurrentMonthParam());
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reconcile, setReconcile] = useState<ReconcileReport | null>(null);
  const [reconciling, setReconciling] = useState(false);

  const loadSummary = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: SummaryData }>(
        `/api/v1/analytics/summary?month=${encodeURIComponent(targetMonth)}`
      );
      setSummary(res.data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat ringkasan keuangan"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary(month);
  }, [month, loadSummary]);

  async function handleReconcile() {
    setReconciling(true);
    try {
      const res = await apiRequest<{ data: ReconcileReport }>(
        "/api/v1/system/reconcile",
        { method: "POST" }
      );
      setReconcile(res.data);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Gagal menjalankan rekonsiliasi"
      );
    } finally {
      setReconciling(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#E2DDD3] pb-5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8A6D3B] font-semibold">
            Financial Statement
          </p>
          <h1 className="font-serif text-3xl font-medium text-[#111315]">
            Dashboard Keuangan
          </h1>
          <p className="text-sm text-[#575A58]">
            Ringkasan kekayaan bersih, arus kas, dan pengeluaran per kategori
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="border border-[#D8D1C4] bg-white px-3 py-2 text-sm font-medium text-[#111315] focus:border-[#0B4F3A] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleReconcile}
            disabled={reconciling}
            className="inline-flex items-center gap-1.5 border border-[#D8D1C4] bg-white hover:bg-[#FBF9F5] px-3.5 py-2 text-sm font-medium text-[#111315] transition"
          >
            <ShieldCheck className="w-4 h-4 text-[#0B4F3A]" />
            {reconciling ? "Memeriksa..." : "Cek Rekonsiliasi"}
          </button>
          <a
            href={`/api/v1/reports/export?month=${encodeURIComponent(month)}`}
            className="inline-flex items-center gap-1.5 border border-[#D8D1C4] bg-white hover:bg-[#FBF9F5] px-3.5 py-2 text-sm font-medium text-[#111315] transition"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </a>
          <Link
            href="/scan"
            className="inline-flex items-center gap-1.5 bg-[#0B4F3A] hover:bg-[#073829] px-4 py-2 text-sm font-semibold text-[#F7F5F0] transition"
          >
            <ScanLine className="w-4 h-4" />
            Scan Struk
          </Link>
        </div>
      </div>

      {/* Reconciliation Result Banner */}
      {reconcile && (
        <div
          className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm ${
            reconcile.isHealthy
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {reconcile.isHealthy ? (
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-semibold">
                {reconcile.isHealthy
                  ? `Buku Besar Sehat & 100% Seimbang (${reconcile.checkedAccounts} akun terverifikasi)`
                  : `Ditemukan ${reconcile.discrepancies.length} selisih saldo pada buku besar`}
              </p>
              <p className="text-xs opacity-80">
                Total Debit: {formatIDR(reconcile.totalDebit)} • Total Kredit:{" "}
                {formatIDR(reconcile.totalCredit)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReconcile(null)}
            className="text-xs underline self-end sm:self-center"
          >
            Tutup
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading || !summary ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" />
          Memuat ringkasan buku besar...
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="border border-[#0B4F3A] bg-[#073829] text-[#F7F5F0] p-5 space-y-2">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#E7CFA1]">
                <span>Kekayaan Bersih (Net Worth)</span>
                <Wallet className="w-4 h-4 text-[#E7CFA1]" />
              </div>
              <p className="font-serif text-2xl font-semibold tabular-nums text-white">
                {formatIDR(summary.netWorth)}
              </p>
              <p className="text-xs text-[#C7D8D1]">
                Aset {formatCompactIDR(summary.totalAssets)} • Kewajiban{" "}
                {formatCompactIDR(summary.totalLiabilities)}
              </p>
            </div>

            <div className="border border-[#D8D1C4] bg-white p-5 space-y-2">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#575A58]">
                <span>Pemasukan ({summary.month})</span>
                <TrendingUp className="w-4 h-4 text-[#0B4F3A]" />
              </div>
              <p className="font-serif text-2xl font-semibold text-[#111315] tabular-nums">
                {formatIDR(summary.totalIncome)}
              </p>
              <p className="text-xs text-[#575A58]">
                {summary.momIncomeChangePct !== null
                  ? `${summary.momIncomeChangePct >= 0 ? "+" : ""}${
                      summary.momIncomeChangePct
                    }% vs ${summary.prevMonth}`
                  : "-"}
              </p>
            </div>

            <div className="border border-[#D8D1C4] bg-white p-5 space-y-2">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#575A58]">
                <span>Pengeluaran ({summary.month})</span>
                <TrendingDown className="w-4 h-4 text-[#8F2D2D]" />
              </div>
              <p className="font-serif text-2xl font-semibold text-[#111315] tabular-nums">
                {formatIDR(summary.totalExpense)}
              </p>
              <p className="text-xs text-[#575A58]">
                {summary.momExpenseChangePct !== null
                  ? `${summary.momExpenseChangePct >= 0 ? "+" : ""}${
                      summary.momExpenseChangePct
                    }% vs ${summary.prevMonth}`
                  : "-"}
              </p>
            </div>

            <div className="border border-[#D8D1C4] bg-white p-5 space-y-2">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#575A58]">
                <span>Arus Kas Bersih</span>
                <span
                  className={`font-mono text-[10px] font-semibold px-2 py-0.5 ${
                    summary.netCashflow >= 0
                      ? "bg-[#E6F2EE] text-[#0B4F3A]"
                      : "bg-[#FBEAEA] text-[#8F2D2D]"
                  }`}
                >
                  {summary.netCashflow >= 0 ? "SURPLUS" : "DEFISIT"}
                </span>
              </div>
              <p
                className={`font-serif text-2xl font-semibold tabular-nums ${
                  summary.netCashflow >= 0 ? "text-[#0B4F3A]" : "text-[#8F2D2D]"
                }`}
              >
                {formatIDR(summary.netCashflow)}
              </p>
              <p className="text-xs text-[#575A58]">
                Pemasukan dikurangi pengeluaran bulan ini
              </p>
            </div>
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Daily Trend */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <h2 className="font-semibold text-slate-900">
                  Tren Arus Kas Harian
                </h2>
                <p className="text-xs text-slate-500">
                  Pergerakan pengeluaran & pemasukan harian selama {summary.month}
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={summary.dailyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                    <YAxis
                      tickFormatter={(v) => formatCompactIDR(Number(v))}
                      tick={{ fontSize: 11 }}
                      width={68}
                    />
                    <Tooltip
                      formatter={(val) => formatIDR(Number(val ?? 0))}
                      labelFormatter={(label) => `Tanggal ${label}`}
                    />
                    <Area
                      type="monotone"
                      dataKey="expense"
                      name="Pengeluaran"
                      stroke="#8F2D2D"
                      fill="#F6E4E4"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="income"
                      name="Pemasukan"
                      stroke="#0B4F3A"
                      fill="#DCECE6"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Category Breakdown */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <h2 className="font-semibold text-slate-900">
                  Pengeluaran per Kategori
                </h2>
                <p className="text-xs text-slate-500">
                  Distribusi otomatis dari transaksi & hasil scan struk
                </p>
              </div>

              {summary.categoryBreakdown.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center text-center text-sm text-slate-400 space-y-2">
                  <p>Belum ada pengeluaran pada bulan ini.</p>
                  <Link
                    href="/scan"
                    className="text-emerald-600 font-medium hover:underline"
                  >
                    Scan struk pertama Anda →
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={summary.categoryBreakdown}
                          dataKey="amount"
                          nameKey="name"
                          innerRadius={45}
                          outerRadius={75}
                          paddingAngle={2}
                        >
                          {summary.categoryBreakdown.map((item, idx) => (
                            <Cell
                              key={item.accountId}
                              fill={CHART_COLORS[idx % CHART_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val) => formatIDR(Number(val ?? 0))}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {summary.categoryBreakdown.map((cat, idx) => (
                      <div
                        key={cat.accountId}
                        className="flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{
                              backgroundColor:
                                CHART_COLORS[idx % CHART_COLORS.length],
                            }}
                          />
                          <span className="text-slate-700 truncate">
                            {cat.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="font-semibold text-slate-900">
                            {formatIDR(cat.amount)}
                          </span>
                          <span className="text-slate-400 w-10 text-right">
                            {cat.percentage}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Wallets & Top Merchants */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Saldo Dompet</h2>
                <Link
                  href="/wallets"
                  className="text-xs font-medium text-emerald-600 hover:underline"
                >
                  Kelola Dompet →
                </Link>
              </div>
              <div className="divide-y divide-slate-100">
                {summary.wallets.map((w) => (
                  <div
                    key={w.id}
                    className="py-2.5 flex items-center justify-between text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-800">{w.name}</p>
                      <p className="text-[11px] text-slate-400">
                        {w.type === "LIABILITY" ? "Kartu Kredit / Kewajiban" : "Aset / Dompet"}
                      </p>
                    </div>
                    <p
                      className={`font-semibold tabular-nums ${
                        w.type === "LIABILITY" ? "text-rose-600" : "text-slate-900"
                      }`}
                    >
                      {formatIDR(w.cachedBalance)}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="font-semibold text-slate-900">
                Top 5 Merchant / Pengeluaran ({summary.month})
              </h2>
              {summary.topMerchants.length === 0 ? (
                <p className="text-sm text-slate-400 py-6 text-center">
                  Belum ada data merchant bulan ini.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {summary.topMerchants.map((m, idx) => (
                    <div
                      key={`${m.name}-${idx}`}
                      className="py-2.5 flex items-center justify-between text-sm"
                    >
                      <div className="min-w-0 pr-3">
                        <p className="font-medium text-slate-800 truncate">
                          {idx + 1}. {m.name}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {m.count} transaksi
                        </p>
                      </div>
                      <p className="font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatIDR(m.amount)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
