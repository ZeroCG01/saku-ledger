"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api-client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiRequest("/api/v1/auth/login", {
        method: "POST",
        body: { email, password },
      });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Gagal masuk ke akun"
      );
    } finally {
      setLoading(false);
    }
  }

  function fillDemoAccount() {
    setEmail("demo@sakuledger.id");
    setPassword("DemoBank#2026");
  }

  return (
    <main className="min-h-screen bg-[#F7F5F0] text-[#111315] flex flex-col items-center justify-center p-5">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-8 h-8 bg-[#0B4F3A] text-[#F7F5F0] flex items-center justify-center font-serif font-semibold text-base">
              S
            </span>
            <span className="font-serif text-xl font-semibold text-[#111315]">
              SakuLedger
            </span>
          </Link>
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8A6D3B]">
            Private Access
          </span>
        </div>

        <div className="bg-white border border-[#D8D1C4] border-t-2 border-t-[#0B4F3A] p-7 sm:p-8 space-y-6 shadow-[0_20px_50px_-30px_rgba(17,19,21,0.16)]">
          <div className="space-y-1.5">
            <h1 className="font-serif text-3xl font-medium text-[#111315]">
              Masuk ke Buku Besar
            </h1>
            <p className="text-sm text-[#575A58]">
              Akses saldo dompet, mutasi double-entry, dan pemindai struk Anda.
            </p>
          </div>

          {error && (
            <div className="border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                className="font-mono text-[11px] uppercase tracking-wider text-[#575A58]"
                htmlFor="email"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full border border-[#D8D1C4] bg-[#FBF9F5] px-3.5 py-2.5 text-sm text-[#111315] placeholder-[#9B9993] focus:border-[#0B4F3A] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                className="font-mono text-[11px] uppercase tracking-wider text-[#575A58]"
                htmlFor="password"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="w-full border border-[#D8D1C4] bg-[#FBF9F5] px-3.5 py-2.5 text-sm text-[#111315] placeholder-[#9B9993] focus:border-[#0B4F3A] focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 bg-[#0B4F3A] hover:bg-[#073829] disabled:opacity-50 px-4 py-3 text-sm font-semibold text-[#F7F5F0] transition"
            >
              {loading ? "Memverifikasi..." : "Masuk"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Demo Recruiter Quick Fill */}
          <div className="border-t border-[#E2DDD3] pt-4 flex items-center justify-between gap-3">
            <div className="text-xs text-[#575A58]">
              <p className="font-medium text-[#111315]">Mode Evaluasi / Demo</p>
              <p className="font-mono text-[11px]">demo@sakuledger.id</p>
            </div>
            <button
              type="button"
              onClick={fillDemoAccount}
              className="px-3 py-1.5 border border-[#B08D57] text-[#8A6D3B] hover:bg-[#F7F5F0] text-xs font-semibold transition"
            >
              Isi Akun Demo
            </button>
          </div>
        </div>

        <p className="text-center text-sm text-[#575A58]">
          Belum punya akun?{" "}
          <Link
            href="/register"
            className="text-[#0B4F3A] hover:underline font-semibold"
          >
            Buka buku besar gratis
          </Link>
        </p>
      </div>
    </main>
  );
}
