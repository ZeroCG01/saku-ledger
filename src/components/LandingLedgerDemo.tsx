"use client";

import { useState } from "react";

interface DemoLine {
  account: string;
  accountType: "ASSET" | "LIABILITY" | "EXPENSE";
  debit: string | null;
  credit: string | null;
}

interface DemoScenario {
  id: string;
  tabLabel: string;
  entryType: "EXPENSE" | "TRANSFER";
  sourceTag: string;
  merchantOrTitle: string;
  summary: string;
  idempotencyKey: string;
  totalDebit: string;
  totalCredit: string;
  lines: DemoLine[];
}

const SCENARIOS: DemoScenario[] = [
  {
    id: "receipt",
    tabLabel: "01. Struk Kafe",
    entryType: "EXPENSE",
    sourceTag: "GEMINI VISION • CONFIDENCE 94%",
    merchantOrTitle: "Fore Coffee Grand Indonesia",
    summary:
      "Pengeluaran Rp67.100 (Iced Aren Latte, Butter Croissant + PPN 11%) otomatis dipetakan ke Makanan & Minuman.",
    idempotencyKey: "rcpt-9f4a-4c18-a812",
    totalDebit: "Rp67.100",
    totalCredit: "Rp67.100",
    lines: [
      {
        account: "Makanan & Minuman",
        accountType: "EXPENSE",
        debit: "Rp67.100",
        credit: null,
      },
      {
        account: "Bank BCA",
        accountType: "ASSET",
        debit: null,
        credit: "Rp67.100",
      },
    ],
  },
  {
    id: "transfer",
    tabLabel: "02. Transfer + BI-FAST",
    entryType: "TRANSFER",
    sourceTag: "3-LINE ATOMIC TRANSFER • FOR UPDATE",
    merchantOrTitle: "Top Up GoPay dari Bank BCA",
    summary:
      "Transfer antar dompet tidak pernah mengacaukan laporan pengeluaran — hanya biaya admin BI-FAST Rp2.500 yang masuk beban.",
    idempotencyKey: "trf-2c71-8e09-b440",
    totalDebit: "Rp1.002.500",
    totalCredit: "Rp1.002.500",
    lines: [
      {
        account: "GoPay",
        accountType: "ASSET",
        debit: "Rp1.000.000",
        credit: null,
      },
      {
        account: "Biaya Admin Bank",
        accountType: "EXPENSE",
        debit: "Rp2.500",
        credit: null,
      },
      {
        account: "Bank BCA",
        accountType: "ASSET",
        debit: null,
        credit: "Rp1.002.500",
      },
    ],
  },
  {
    id: "split",
    tabLabel: "03. Split Supermarket",
    entryType: "EXPENSE",
    sourceTag: "SPLIT MULTI-KATEGORI • LIABILITY LIMIT CHECK",
    merchantOrTitle: "Ranch Market — Kartu Kredit Mandiri",
    summary:
      "Satu struk belanja dibagi ke dua kategori berbeda dalam satu jurnal atomik sekaligus mengecek batas limit kartu kredit.",
    idempotencyKey: "spl-7a10-3d55-e19c",
    totalDebit: "Rp765.000",
    totalCredit: "Rp765.000",
    lines: [
      {
        account: "Belanja Harian & Groceries",
        accountType: "EXPENSE",
        debit: "Rp620.000",
        credit: null,
      },
      {
        account: "Kesehatan & Obat",
        accountType: "EXPENSE",
        debit: "Rp145.000",
        credit: null,
      },
      {
        account: "Kartu Kredit Mandiri",
        accountType: "LIABILITY",
        debit: null,
        credit: "Rp765.000",
      },
    ],
  },
];

export function LandingLedgerDemo() {
  const [activeId, setActiveId] = useState<string>(SCENARIOS[0]!.id);
  const current = SCENARIOS.find((s) => s.id === activeId) ?? SCENARIOS[0]!;

  return (
    <div className="bg-white border border-[#D8D1C4] shadow-[0_20px_50px_-28px_rgba(17,19,21,0.18)]">
      {/* Top Specimen Bar */}
      <div className="px-5 py-3.5 border-b border-[#E2DDD3] bg-[#FBF9F5] flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#575A58]">
          Journal Entry Specimen
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#0B4F3A] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-[#0B4F3A]" />
          POSTED • BALANCED
        </span>
      </div>

      {/* Scenario Switcher Tabs */}
      <div className="grid grid-cols-3 border-b border-[#E2DDD3] bg-[#F7F5F0]">
        {SCENARIOS.map((s) => {
          const active = s.id === current.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveId(s.id)}
              className={`px-3 py-2.5 text-left font-mono text-[11px] transition border-r last:border-r-0 border-[#E2DDD3] ${
                active
                  ? "bg-white text-[#0B4F3A] font-semibold border-b-2 border-b-[#0B4F3A] -mb-px"
                  : "text-[#575A58] hover:text-[#111315] hover:bg-[#EFEBE2]/70"
              }`}
            >
              {s.tabLabel}
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="p-5 sm:p-6 space-y-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[#8A6D3B] font-semibold">
              {current.sourceTag}
            </span>
            <span className="font-mono text-[10px] text-[#575A58]">
              KEY: {current.idempotencyKey}
            </span>
          </div>
          <h3 className="font-serif text-xl font-semibold text-[#111315]">
            {current.merchantOrTitle}
          </h3>
          <p className="text-xs leading-relaxed text-[#575A58] border-l-2 border-[#B08D57] pl-3">
            {current.summary}
          </p>
        </div>

        {/* Accounting Ledger Table */}
        <div className="border border-[#E2DDD3]">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F7F5F0] text-[#575A58] font-mono text-[10px] uppercase tracking-wider border-b border-[#E2DDD3]">
                <th className="text-left px-3.5 py-2.5 font-medium">Akun</th>
                <th className="text-right px-3.5 py-2.5 font-medium">Debit</th>
                <th className="text-right px-3.5 py-2.5 font-medium">Kredit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8DF]">
              {current.lines.map((line) => (
                <tr key={`${line.account}-${line.debit ?? line.credit}`}>
                  <td className="px-3.5 py-2.5">
                    <p className="font-medium text-[#111315]">{line.account}</p>
                    <p className="font-mono text-[10px] text-[#7A7D7B]">
                      {line.accountType}
                    </p>
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#0B4F3A] font-medium">
                    {line.debit ?? "—"}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#8F2D2D] font-medium">
                    {line.credit ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[#FBF9F5] border-t border-[#D8D1C4] font-mono text-[11px] font-semibold text-[#111315]">
                <td className="px-3.5 py-2.5 uppercase tracking-wider text-[#575A58]">
                  Invariant: Σ Debit = Σ Kredit
                </td>
                <td className="px-3.5 py-2.5 text-right tabular-nums">
                  {current.totalDebit}
                </td>
                <td className="px-3.5 py-2.5 text-right tabular-nums">
                  {current.totalCredit}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Footer Technical Metadata */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 font-mono text-[10px] text-[#575A58]">
          <span>TX ISOLATION: READ COMMITTED + ROW LOCK</span>
          <span className="text-[#0B4F3A] font-semibold">NUMERIC(19, 2)</span>
        </div>
      </div>
    </div>
  );
}
