import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SakuLedger — Personal Finance & Mini Core Banking",
  description:
    "Aplikasi keuangan pribadi berbasis Double-Entry Ledger dengan Smart Receipt Scanner.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
