"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Wallet,
  ArrowLeftRight,
  ScanLine,
  PiggyBank,
  ShieldCheck,
  LogOut,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/scan", label: "Scan Struk", icon: ScanLine },
  { href: "/transactions", label: "Ledger & Mutasi", icon: ArrowLeftRight },
  { href: "/wallets", label: "Dompet & CoA", icon: Wallet },
  { href: "/budgets", label: "Budget", icon: PiggyBank },
  { href: "/security", label: "Keamanan & Audit", icon: ShieldCheck },
];

export function AppShell({
  userName,
  userEmail,
  children,
}: {
  userName: string;
  userEmail: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await apiRequest("/api/v1/auth/logout", { method: "POST" }).catch(() => null);
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#F7F5F0] text-[#111315] flex flex-col lg:flex-row">
      {/* Desktop Sidebar — Deep British Racing Green */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-[#073829] text-[#F7F5F0] border-r border-[#0B4F3A] shrink-0">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-9 h-9 bg-[#B08D57]/20 border border-[#B08D57]/60 flex items-center justify-center font-serif text-[#E7CFA1] font-semibold text-base">
            S
          </div>
          <div>
            <p className="font-serif text-lg font-semibold text-white leading-none">
              SakuLedger
            </p>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#C5B08B] mt-1">
              Core Personal Ledger
            </p>
          </div>
        </div>

        <div className="p-3.5">
          <Link
            href="/scan"
            className="w-full inline-flex items-center justify-center gap-2 bg-[#F7F5F0] hover:bg-white text-[#073829] font-semibold text-xs uppercase tracking-wider px-4 py-2.5 transition"
          >
            <ScanLine className="w-4 h-4" />
            Scan Struk Cepat
          </Link>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition border-l-2 ${
                  active
                    ? "bg-[#0B4F3A] text-white border-[#D4B47C]"
                    : "border-transparent text-[#C7D8D1] hover:bg-[#0B4F3A]/60 hover:text-white"
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? "text-[#E7CFA1]" : "text-[#9AB5AA]"
                  }`}
                />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">{userName}</p>
            <p className="font-mono text-[11px] text-[#A9C2B8] truncate">
              {userEmail}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 border border-white/20 hover:border-white/40 px-3 py-2 text-xs font-medium text-[#D4DFDA] hover:text-white transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#073829] text-[#F7F5F0] px-4 py-3 flex items-center justify-between border-b border-[#0B4F3A]">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 bg-[#B08D57]/20 border border-[#B08D57]/60 flex items-center justify-center font-serif text-[#E7CFA1] font-semibold text-sm">
            S
          </div>
          <span className="font-serif text-base font-semibold">SakuLedger</span>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 text-xs text-[#D4DFDA] hover:text-white"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
        {children}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#D8D1C4] px-1 py-1.5 grid grid-cols-6 gap-0.5 shadow-lg">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center py-1 text-[10px] font-medium ${
                active
                  ? "text-[#0B4F3A] bg-[#F7F5F0] border-t-2 border-[#0B4F3A]"
                  : "text-[#575A58]"
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span className="truncate max-w-full px-0.5">
                {item.label.split(" ")[0]}
              </span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
