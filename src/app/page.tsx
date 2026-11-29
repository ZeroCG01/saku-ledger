import Link from "next/link";
import {
  ShieldCheck,
  BookOpenCheck,
  ScanLine,
  BarChart3,
  ArrowRight,
  Lock,
} from "lucide-react";

const highlights = [
  {
    title: "Double-Entry Ledger",
    description:
      "Setiap transaksi dijamin seimbang (Debit = Kredit) dengan aturan immutable ledger & reversal.",
    icon: BookOpenCheck,
  },
  {
    title: "Smart Receipt Scanner",
    description:
      "Foto struk belanja untuk otomatis mengekstrak merchant, item, total, dan ringkasan kategori via Gemini AI.",
    icon: ScanLine,
  },
  {
    title: "Banking-Grade Integrity",
    description:
      "Idempotency key, row-level locking, zero floating-point arithmetic, rekonsiliasi saldo, & audit trail.",
    icon: ShieldCheck,
  },
  {
    title: "Cashflow & Budgeting",
    description:
      "Pantau kekayaan bersih, arus kas bulanan, batas anggaran per kategori, dan ekspor CSV aman.",
    icon: BarChart3,
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-4xl w-full space-y-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-bold">
              SL
            </div>
            <span className="font-semibold text-white text-lg">SakuLedger</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="px-4 py-2 text-sm font-medium text-slate-200 hover:text-white transition"
            >
              Masuk
            </Link>
            <Link
              href="/register"
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition"
            >
              Daftar Gratis
            </Link>
          </div>
        </div>

        <div className="space-y-4 pt-4">
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 text-xs font-medium text-emerald-300">
            <Lock className="w-3.5 h-3.5" />
            Mini Core Banking Architecture • Personal Finance
          </span>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
            Kelola Keuangan Pribadi dengan Standar{" "}
            <span className="text-emerald-400">Buku Besar Perbankan</span>
          </h1>
          <p className="text-slate-300 text-lg max-w-2xl leading-relaxed">
            Catat multi-dompet, transfer antar bank, dan foto struk belanja
            otomatis — ditenagai mesin <em>Double-Entry Ledger</em>,{" "}
            <em>Idempotency</em>, dan <em>Audit Trail</em>.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
            >
              Mulai Gunakan Sekarang
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-700 hover:border-slate-500 bg-slate-900/80 text-slate-200 font-medium text-sm transition"
            >
              Buka Dashboard
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {highlights.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-2"
              >
                <div className="flex items-center gap-2.5 text-emerald-400">
                  <Icon className="w-5 h-5" />
                  <h2 className="font-semibold text-white">{item.title}</h2>
                </div>
                <p className="text-sm text-slate-400 leading-relaxed">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>
            Stack: <strong className="text-slate-200">Next.js + TypeScript</strong>{" "}
            • <strong className="text-slate-200">Supabase PostgreSQL</strong> •{" "}
            <strong className="text-slate-200">Gemini Vision AI</strong>
          </span>
          <a
            href="/api/v1/health"
            className="text-emerald-400 hover:text-emerald-300 underline underline-offset-4"
          >
            Status API (/api/v1/health)
          </a>
        </div>
      </div>
    </main>
  );
}
