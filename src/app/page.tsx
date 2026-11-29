import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { LandingLedgerDemo } from "@/components/LandingLedgerDemo";

const SPECIFICATIONS = [
  {
    number: "01",
    title: "Double-Entry & Immutable Reversal",
    metric: "SUM(DEBIT) === SUM(KREDIT)",
    body: "Setiap rupiah keluar selalu memiliki pasangan kredit yang seimbang. Transaksi berstatus POSTED tidak pernah dihapus — koreksi dilakukan melalui jurnal pembalik (Reversal) dengan verifikasi PIN 6 digit.",
  },
  {
    number: "02",
    title: "Zero Race Condition & Idempotency",
    metric: "SELECT ... ORDER BY id ASC FOR UPDATE",
    body: "Penguncian baris PostgreSQL berurutan mencegah deadlock dan overdraft saat transaksi paralel. Header Idempotency-Key mencegah pencatatan ganda akibat klik dua kali atau retry jaringan.",
  },
  {
    number: "03",
    title: "Smart Receipt Scanner (Gemini AI)",
    metric: "MAGIC BYTES + SHA-256 + MATH CHECK",
    body: "Unggah foto struk kasir Indonesia untuk ekstraksi otomatis merchant, rincian item, PPN/service charge, dan kategori. Dilengkapi deteksi struk duplikat, verifikasi manual, dan split multi-kategori.",
  },
  {
    number: "04",
    title: "EOD Self-Reconciliation & Audit Trail",
    metric: "CACHED BALANCE == Σ LEDGER LINES",
    body: "Satu klik untuk mencocokkan saldo seluruh rekening terhadap agregasi baris buku besar. Setiap login, perubahan PIN, posting jurnal, dan ekspor CSV tercatat permanen di audit trail.",
  },
];

const TEST_EVIDENCE = [
  {
    label: "Race Condition Test (Supabase Live)",
    result: "10 paralel Rp20rb → 5 sukses, 5 ditolak, saldo Rp0",
  },
  {
    label: "Idempotency Parallel Replay",
    result: "5 request kunci identik → tepat 1 jurnal tercatat",
  },
  {
    label: "Presisi Aritmetika Uang",
    result: "PostgreSQL NUMERIC(19,2) + Decimal.js (0 rounding error)",
  },
  {
    label: "Automated Verification Suite",
    result: "16/16 Vitest unit & integration tests passed",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#F7F5F0] text-[#111315]">
      {/* Minimal Editorial Header */}
      <header className="sticky top-0 z-30 bg-[#F7F5F0]/90 backdrop-blur-sm border-b border-[#E2DDD3]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 group">
            <BrandLogo size={36} />
            <div className="leading-none">
              <span className="font-serif text-xl font-semibold tracking-tight text-[#111315]">
                SakuLedger
              </span>
              <span className="hidden sm:inline-block ml-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[#8A6D3B]">
                Core Personal Ledger
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-[#575A58]">
            <a href="#spesifikasi" className="hover:text-[#111315] transition">
              Arsitektur
            </a>
            <a href="#verifikasi" className="hover:text-[#111315] transition">
              Bukti Pengujian
            </a>
            <a
              href="https://github.com/ZeroCG01/saku-ledger"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#111315] transition"
            >
              GitHub
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="px-3.5 py-2 text-xs font-semibold text-[#111315] hover:text-[#0B4F3A] transition"
            >
              Masuk
            </Link>
            <Link
              href="/register"
              className="px-4 py-2 text-xs font-semibold bg-[#0B4F3A] hover:bg-[#073829] text-[#F7F5F0] transition"
            >
              Buka Buku Besar
            </Link>
          </div>
        </div>
      </header>

      {/* Asymmetric Editorial Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-start">
          {/* Left Copy */}
          <div className="lg:col-span-6 space-y-7 pt-2">
            <div className="inline-flex items-center gap-2.5 border-b border-[#B08D57] pb-1.5">
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#0B4F3A] font-semibold">
                Private Ledger Standard • Indonesia
              </span>
            </div>

            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[54px] font-medium tracking-[-0.02em] leading-[1.08] text-[#111315]">
              Buku besar pribadi dengan{" "}
              <span className="italic text-[#0B4F3A]">disiplin perbankan.</span>
            </h1>

            <p className="text-base text-[#575A58] leading-relaxed max-w-xl">
              Kelola rekening bank, e-wallet, kartu kredit, hingga foto struk
              belanja harian dalam satu aplikasi — ditopang mesin{" "}
              <strong className="font-semibold text-[#111315]">
                Double-Entry Ledger
              </strong>
              , penguncian transaksi paralel, dan rekonsiliasi saldo otomatis.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/register"
                className="inline-flex items-center gap-2.5 px-6 py-3.5 bg-[#0B4F3A] hover:bg-[#073829] text-[#F7F5F0] text-sm font-semibold transition"
              >
                Mulai Catat Keuangan
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-6 py-3.5 border border-[#111315]/25 hover:border-[#111315] bg-white text-[#111315] text-sm font-semibold transition"
              >
                Coba Akun Demo
              </Link>
            </div>

            {/* Key Architectural Strip */}
            <div className="grid grid-cols-3 border-t border-b border-[#E2DDD3] divide-x divide-[#E2DDD3] pt-4 pb-4">
              <div className="pr-4">
                <p className="font-mono text-sm sm:text-base font-semibold text-[#111315]">
                  DECIMAL(19,2)
                </p>
                <p className="text-[11px] text-[#575A58] mt-0.5">
                  Tanpa floating-point
                </p>
              </div>
              <div className="px-4">
                <p className="font-mono text-sm sm:text-base font-semibold text-[#0B4F3A]">
                  0 Selisih
                </p>
                <p className="text-[11px] text-[#575A58] mt-0.5">
                  Self-reconciliation
                </p>
              </div>
              <div className="pl-4">
                <p className="font-mono text-sm sm:text-base font-semibold text-[#111315]">
                  Gemini AI
                </p>
                <p className="text-[11px] text-[#575A58] mt-0.5">
                  Scan struk → kategori
                </p>
              </div>
            </div>
          </div>

          {/* Right Live Interactive Specimen */}
          <div className="lg:col-span-6">
            <LandingLedgerDemo />
          </div>
        </div>
      </section>

      {/* Architectural Specification Grid (Hairline Swiss Matrix) */}
      <section
        id="spesifikasi"
        className="border-t border-[#E2DDD3] bg-white"
      >
        <div className="max-w-6xl mx-auto px-6 py-16 lg:py-20 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2DDD3] pb-6">
            <div className="space-y-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#8A6D3B] font-semibold">
                Engineering Specification
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-medium text-[#111315]">
                Bukan sekadar catat pemasukan dan pengeluaran.
              </h2>
            </div>
            <p className="text-sm text-[#575A58] max-w-md">
              Dirancang untuk menjawab tantangan nyata sistem keuangan:
              konsistensi data, pencegahan transaksi ganda, dan auditabilitas
              penuh.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 border-l border-t border-[#E2DDD3]">
            {SPECIFICATIONS.map((spec) => (
              <article
                key={spec.number}
                className="p-7 sm:p-8 border-r border-b border-[#E2DDD3] space-y-3 hover:bg-[#FBF9F5] transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-serif text-2xl text-[#B08D57] font-medium">
                    {spec.number}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider px-2.5 py-1 bg-[#F7F5F0] border border-[#E2DDD3] text-[#0B4F3A]">
                    {spec.metric}
                  </span>
                </div>
                <h3 className="font-serif text-xl font-semibold text-[#111315]">
                  {spec.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#575A58]">
                  {spec.body}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Deep Forest Pine Verification & Recruiter Access Band */}
      <section
        id="verifikasi"
        className="bg-[#073829] text-[#F7F5F0] border-t border-[#0B4F3A]"
      >
        <div className="max-w-6xl mx-auto px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#D4B47C]">
                Verified on Supabase PostgreSQL
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-medium text-white">
                Teruji langsung terhadap skenario konkurensi nyata.
              </h2>
            </div>

            <div className="divide-y divide-white/15 border-t border-b border-white/15">
              {TEST_EVIDENCE.map((item) => (
                <div
                  key={item.label}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm"
                >
                  <span className="text-[#D4DFDA] font-medium">
                    {item.label}
                  </span>
                  <span className="font-mono text-xs text-[#E7CFA1]">
                    {item.result}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Recruiter Demo Access Dossier */}
          <div className="lg:col-span-5 bg-[#0B4F3A] border border-white/15 p-6 sm:p-7 space-y-5">
            <div className="space-y-1 border-b border-white/15 pb-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#E7CFA1]">
                Akses Evaluasi / Recruiter Demo
              </p>
              <h3 className="font-serif text-2xl font-medium text-white">
                Eksplorasi tanpa registrasi
              </h3>
            </div>

            <div className="space-y-2.5 font-mono text-xs">
              <div className="flex items-center justify-between gap-2 bg-[#073829]/70 px-3.5 py-2.5 border border-white/10">
                <span className="text-[#A9C2B8]">EMAIL</span>
                <span className="text-white select-all">demo@sakuledger.id</span>
              </div>
              <div className="flex items-center justify-between gap-2 bg-[#073829]/70 px-3.5 py-2.5 border border-white/10">
                <span className="text-[#A9C2B8]">PASSWORD</span>
                <span className="text-white select-all">DemoBank#2026</span>
              </div>
              <div className="flex items-center justify-between gap-2 bg-[#073829]/70 px-3.5 py-2.5 border border-white/10">
                <span className="text-[#A9C2B8]">PIN REVERSAL</span>
                <span className="text-white select-all">123456</span>
              </div>
            </div>

            <p className="text-xs text-[#C7D8D1] leading-relaxed">
              Sudah terisi dompet Bank BCA, Bank Jago, GoPay, Kartu Kredit
              Mandiri, mutasi transfer + BI-FAST, split kategori, dan budget
              bulanan.
            </p>

            <Link
              href="/login"
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#F7F5F0] hover:bg-white text-[#073829] text-sm font-semibold transition"
            >
              Masuk ke Akun Demo
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Editorial Footer */}
      <footer className="bg-[#F7F5F0] border-t border-[#E2DDD3]">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#575A58]">
          <div className="flex items-center gap-3">
            <BrandLogo size={32} />
            <div className="space-y-0.5">
              <p className="font-serif text-base font-semibold text-[#111315] leading-none">
                SakuLedger
              </p>
              <p>
                Next.js App Router • TypeScript • Supabase PostgreSQL • Prisma •
                Gemini Vision AI
              </p>
            </div>
          </div>
          <div className="flex items-center gap-5 font-mono text-[11px]">
            <a
              href="/api/v1/health"
              className="text-[#0B4F3A] hover:underline underline-offset-4"
            >
              /api/v1/health
            </a>
            <a
              href="https://github.com/ZeroCG01/saku-ledger"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#111315]"
            >
              Source Code
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
