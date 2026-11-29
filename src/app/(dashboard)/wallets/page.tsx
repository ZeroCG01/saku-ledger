"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Plus, Wallet, CreditCard, Tag, ShieldCheck } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { formatIDR } from "@/lib/format";

interface AccountItem {
  id: string;
  name: string;
  slug: string;
  type: "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";
  currency: string;
  cachedBalance: string;
  creditLimit: string;
  isSystem: boolean;
  isActive: boolean;
}

export default function WalletsPage() {
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [type, setType] = useState<"ASSET" | "LIABILITY" | "EXPENSE" | "INCOME">("ASSET");
  const [openingBalance, setOpeningBalance] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ data: AccountItem[] }>("/api/v1/accounts");
      setAccounts(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal memuat akun");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiRequest("/api/v1/accounts", {
        method: "POST",
        body: {
          name,
          type,
          openingBalance:
            (type === "ASSET" || type === "LIABILITY") && openingBalance
              ? openingBalance
              : undefined,
          creditLimit:
            type === "LIABILITY" && creditLimit ? creditLimit : undefined,
        },
      });
      setName("");
      setOpeningBalance("");
      setCreditLimit("");
      setSuccess(
        "Akun berhasil dibuat. Jika ada saldo awal, jurnal Opening Balance otomatis dicatat ke buku besar."
      );
      await loadAccounts();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Gagal membuat akun");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(acc: AccountItem) {
    setError(null);
    try {
      await apiRequest(`/api/v1/accounts/${acc.id}`, {
        method: "PATCH",
        body: { isActive: !acc.isActive },
      });
      await loadAccounts();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Gagal mengubah status akun"
      );
    }
  }

  const wallets = accounts.filter((a) => a.type === "ASSET" || a.type === "LIABILITY");
  const expenseCats = accounts.filter((a) => a.type === "EXPENSE");
  const incomeCats = accounts.filter((a) => a.type === "INCOME");

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E2DDD3] pb-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8A6D3B] font-semibold">
          Chart of Accounts
        </p>
        <h1 className="font-serif text-3xl font-medium text-[#111315]">
          Dompet & Chart of Accounts (CoA)
        </h1>
        <p className="text-sm text-[#575A58]">
          Kelola rekening bank, e-wallet, kartu kredit, serta kategori pemasukan
          dan pengeluaran. Saldo hanya berubah lewat jurnal double-entry.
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

      {/* Create Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <h2 className="font-semibold text-slate-900 flex items-center gap-2">
          <Plus className="w-4 h-4 text-emerald-600" />
          Tambah Dompet atau Kategori Baru
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600">
              Nama Akun / Dompet
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Bank BCA / GoPay / CC Mandiri"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600">Tipe Akun</label>
            <select
              value={type}
              onChange={(e) =>
                setType(
                  e.target.value as "ASSET" | "LIABILITY" | "EXPENSE" | "INCOME"
                )
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:border-emerald-500 focus:outline-none"
            >
              <option value="ASSET">Dompet / Bank / E-Wallet (ASSET)</option>
              <option value="LIABILITY">Kartu Kredit / PayLater (LIABILITY)</option>
              <option value="EXPENSE">Kategori Pengeluaran (EXPENSE)</option>
              <option value="INCOME">Kategori Pemasukan (INCOME)</option>
            </select>
          </div>

          {(type === "ASSET" || type === "LIABILITY") && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">
                {type === "ASSET" ? "Saldo Awal (Rp)" : "Tagihan Awal (Rp)"}
              </label>
              <input
                type="number"
                min="0"
                step="100"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}

          {type === "LIABILITY" && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">
                Limit Kredit (Rp, opsional)
              </label>
              <input
                type="number"
                min="0"
                step="1000"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                placeholder="10000000"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Saldo awal dicatat otomatis lewat jurnal Opening Balance Equity
          </span>
          <button
            type="submit"
            disabled={submitting}
            className="bg-[#0B4F3A] hover:bg-[#073829] disabled:opacity-50 px-5 py-2 text-sm font-semibold text-[#F7F5F0] transition"
          >
            {submitting ? "Menyimpan..." : "Simpan Akun"}
          </button>
        </div>
      </form>

      {loading ? (
        <p className="text-sm text-slate-500">Memuat daftar akun...</p>
      ) : (
        <div className="space-y-6">
          {/* Wallets */}
          <section className="space-y-3">
            <h2 className="font-semibold text-slate-900 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-emerald-600" />
              Dompet & Kartu Kredit ({wallets.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {wallets.map((w) => (
                <div
                  key={w.id}
                  className={`rounded-2xl border p-4 space-y-3 bg-white ${
                    w.isActive ? "border-slate-200" : "border-slate-200 opacity-60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {w.type === "LIABILITY" ? (
                        <CreditCard className="w-4 h-4 text-rose-500" />
                      ) : (
                        <Wallet className="w-4 h-4 text-emerald-600" />
                      )}
                      <div>
                        <p className="font-semibold text-slate-900 text-sm">
                          {w.name}
                        </p>
                        <p className="text-[11px] text-slate-400">{w.type}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleActive(w)}
                      className="text-xs px-2 py-0.5 rounded-md border border-slate-200 hover:bg-slate-50 text-slate-600"
                    >
                      {w.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  </div>
                  <p className="text-xl font-bold text-slate-900 tabular-nums">
                    {formatIDR(w.cachedBalance)}
                  </p>
                  {w.type === "LIABILITY" && Number(w.creditLimit) > 0 && (
                    <p className="text-xs text-slate-500">
                      Limit kredit: {formatIDR(w.creditLimit)}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Categories */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                <Tag className="w-4 h-4 text-rose-500" />
                Kategori Pengeluaran ({expenseCats.length})
              </h2>
              <div className="divide-y divide-slate-100">
                {expenseCats.map((cat) => (
                  <div
                    key={cat.id}
                    className="py-2.5 flex items-center justify-between text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-800">{cat.name}</p>
                      <p className="text-[11px] text-slate-400">
                        slug: {cat.slug}
                        {cat.isSystem ? " • sistem" : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-medium text-slate-600 tabular-nums">
                        Total: {formatIDR(cat.cachedBalance)}
                      </span>
                      {!cat.isSystem && (
                        <button
                          type="button"
                          onClick={() => toggleActive(cat)}
                          className="text-xs text-slate-500 hover:text-slate-900 underline"
                        >
                          {cat.isActive ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                <Tag className="w-4 h-4 text-emerald-600" />
                Kategori Pemasukan ({incomeCats.length})
              </h2>
              <div className="divide-y divide-slate-100">
                {incomeCats.map((cat) => (
                  <div
                    key={cat.id}
                    className="py-2.5 flex items-center justify-between text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-800">{cat.name}</p>
                      <p className="text-[11px] text-slate-400">slug: {cat.slug}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-medium text-emerald-700 tabular-nums">
                        Total: {formatIDR(cat.cachedBalance)}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleActive(cat)}
                        className="text-xs text-slate-500 hover:text-slate-900 underline"
                      >
                        {cat.isActive ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
