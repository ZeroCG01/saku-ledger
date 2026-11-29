"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { KeyRound, ShieldCheck, Activity, AlertTriangle } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { formatDateTimeID, formatIDR } from "@/lib/format";

interface UserProfile {
  id: string;
  email: string;
  name: string;
  hasPin: boolean;
}

interface AuditLogRecord {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  createdAt: string;
  metadata: Record<string, unknown> | null;
}

interface ReconcileReport {
  isHealthy: boolean;
  isLedgerBalanced: boolean;
  checkedAccounts: number;
  totalDebit: string;
  totalCredit: string;
  discrepancies: Array<{
    accountName: string;
    cachedBalance: string;
    computedBalance: string;
    difference: string;
  }>;
  checkedAt: string;
}

export default function SecurityPage() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [reconcile, setReconcile] = useState<ReconcileReport | null>(null);
  const [savingPin, setSavingPin] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [meRes, logRes] = await Promise.all([
        apiRequest<{ data: UserProfile }>("/api/v1/auth/me"),
        apiRequest<{ data: { items: AuditLogRecord[] } }>(
          "/api/v1/audit-logs?limit=50"
        ),
      ]);
      setProfile(meRes.data);
      setLogs(logRes.data.items);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Gagal memuat data keamanan"
      );
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSavePin(e: FormEvent) {
    e.preventDefault();
    setSavingPin(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ message: string }>("/api/v1/auth/pin", {
        method: "POST",
        body: {
          currentPin: profile?.hasPin ? currentPin : undefined,
          newPin,
        },
      });
      setSuccess(res.message);
      setCurrentPin("");
      setNewPin("");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal menyimpan PIN");
    } finally {
      setSavingPin(false);
    }
  }

  async function handleRunReconcile() {
    setReconciling(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: ReconcileReport }>(
        "/api/v1/system/reconcile",
        { method: "POST" }
      );
      setReconcile(res.data);
      await loadData();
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
      <div className="border-b border-[#E2DDD3] pb-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8A6D3B] font-semibold">
          Governance & Audit
        </p>
        <h1 className="font-serif text-3xl font-medium text-[#111315]">
          Keamanan, Rekonsiliasi & Audit Trail
        </h1>
        <p className="text-sm text-[#575A58]">
          Kontrol keamanan bergaya perbankan: PIN transaksi untuk aksi sensitif,
          verifikasi keseimbangan buku besar, dan jejak audit permanen.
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* PIN Form */}
        <form
          onSubmit={handleSavePin}
          className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-600" />
              PIN Transaksi (6 Digit)
            </h2>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                profile?.hasPin
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {profile?.hasPin ? "Aktif" : "Belum Diaktifkan"}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Saat aktif, PIN transaksi diwajibkan sebelum melakukan{" "}
            <strong>Reversal</strong> jurnal buku besar.
          </p>

          {profile?.hasPin && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">
                PIN Saat Ini
              </label>
              <input
                type="password"
                required
                inputMode="numeric"
                maxLength={6}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
                placeholder="••••••"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tracking-widest"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600">
              {profile?.hasPin ? "PIN Baru (6 digit)" : "Buat PIN (6 digit)"}
            </label>
            <input
              type="password"
              required
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tracking-widest"
            />
          </div>

          <button
            type="submit"
            disabled={savingPin}
            className="bg-[#0B4F3A] hover:bg-[#073829] disabled:opacity-50 px-4 py-2 text-sm font-semibold text-[#F7F5F0] transition"
          >
            {savingPin
              ? "Menyimpan..."
              : profile?.hasPin
              ? "Ubah PIN Transaksi"
              : "Aktifkan PIN Transaksi"}
          </button>
        </form>

        {/* Self-Reconciliation Panel */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Self-Reconciliation Buku Besar (EOD Check)
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Menghitung ulang saldo setiap dompet & kategori langsung dari
            seluruh baris <code>ledger_lines</code> lalu mencocokkannya dengan{" "}
            <code>cached_balance</code> serta memverifikasi{" "}
            <code>SUM(DEBIT) == SUM(KREDIT)</code>.
          </p>

          <button
            type="button"
            disabled={reconciling}
            onClick={handleRunReconcile}
            className="bg-[#073829] hover:bg-[#0B4F3A] disabled:opacity-50 px-4 py-2 text-sm font-semibold text-[#F7F5F0] transition"
          >
            {reconciling ? "Menjalankan Rekonsiliasi..." : "Jalankan Rekonsiliasi Sekarang"}
          </button>

          {reconcile && (
            <div
              className={`rounded-xl border p-4 text-xs space-y-1.5 ${
                reconcile.isHealthy
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-900"
              }`}
            >
              <p className="font-semibold flex items-center gap-1.5">
                {reconcile.isHealthy ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                )}
                Status: {reconcile.isHealthy ? "HEALTHY (0 Selisih)" : "DISCREPANCY DETECTED"}
              </p>
              <p>Akun diperiksa: {reconcile.checkedAccounts}</p>
              <p>Total Debit: {formatIDR(reconcile.totalDebit)}</p>
              <p>Total Kredit: {formatIDR(reconcile.totalCredit)}</p>
              <p>Waktu cek: {formatDateTimeID(reconcile.checkedAt)}</p>
            </div>
          )}
        </div>
      </div>

      {/* Audit Trail Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-600" />
          <h2 className="font-semibold text-slate-900">
            Riwayat Audit Trail ({logs.length} aktivitas terbaru)
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-left text-slate-500 border-b border-slate-100">
                <th className="px-4 py-3 font-medium">Waktu</th>
                <th className="px-4 py-3 font-medium">Aksi</th>
                <th className="px-4 py-3 font-medium">Entitas</th>
                <th className="px-4 py-3 font-medium">IP</th>
                <th className="px-4 py-3 font-medium">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                    {formatDateTimeID(log.createdAt)}
                  </td>
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                    {log.action}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">
                    {log.entityType}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-500">
                    {log.ipAddress || "-"}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 max-w-xs truncate">
                    {log.metadata ? JSON.stringify(log.metadata) : "-"}
                  </td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-slate-400"
                  >
                    Belum ada catatan audit.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
