# SakuLedger — Personal Finance & Smart Receipt Tracker with Mini Core Banking Architecture

**SakuLedger** adalah aplikasi manajemen keuangan pribadi harian yang dibangun dengan standar rekayasa perangkat lunak perbankan (**Double-Entry Ledger**, **ACID & Row-Level Locking**, **Idempotency**, **Immutable Reversal**, **EOD Self-Reconciliation**, dan **Audit Trail**) serta dilengkapi **Smart Receipt Scanner** berbasis **Gemini Vision AI**.

> Dibangun untuk dua tujuan sekaligus: nyaman dipakai sehari-hari di HP/desktop untuk mencatat keuangan pribadi, sekaligus menjadi portofolio *engineering* berstandar industri perbankan & *fintech*.

---

## Mengapa *Banking-Grade*?

Berbeda dengan aplikasi *expense tracker* CRUD biasa yang langsung menjalankan `UPDATE wallets SET balance = balance - amount`, SakuLedger menerapkan prinsip inti *Core Banking*:

| Prinsip Perbankan | Implementasi di SakuLedger | Lokasi Kode |
| :--- | :--- | :--- |
| **Double-Entry Bookkeeping** | Setiap mutasi menciptakan minimal 2 baris jurnal dengan jaminan `SUM(DEBIT) === SUM(CREDIT)`. Transfer antar dompet tidak pernah salah terhitung sebagai pengeluaran; biaya admin bank (mis. Rp2.500 BI-FAST) dicatat pada baris beban terpisah. | `src/server/ledger/ledger.service.ts` |
| **Zero Floating-Point Error** | Seluruh nominal disimpan sebagai `NUMERIC(19, 2)` di PostgreSQL dan dihitung memakai `Decimal.js` — bebas dari bug presisi `number` JavaScript (`0.1 + 0.2 !== 0.3`). | `src/server/ledger/normal-balance.ts` |
| **Race Condition & Deadlock Prevention** | Setiap posting jurnal dijalankan dalam PostgreSQL interactive transaction dengan *row-level locking* (`SELECT ... FOR UPDATE`) berurutan konsisten (`ORDER BY id ASC`) untuk mencegah saldo minus (*overdraft*) maupun *deadlock*. | `src/server/ledger/ledger.service.ts` |
| **Idempotency Key** | Semua endpoint transaksi mewajibkan header `Idempotency-Key` dengan constraint `UNIQUE (user_id, idempotency_key)` sehingga klik ganda atau *retry* jaringan tidak pernah menimbulkan transaksi dobel. | `src/server/lib/request-context.ts` |
| **Immutable Ledger & Reversal** | Jurnal `POSTED` tidak pernah di-`UPDATE` atau di-`DELETE`. Koreksi dilakukan lewat jurnal pembalik (`REVERSAL`) dengan verifikasi PIN transaksi 6 digit. | `src/server/ledger/ledger.service.ts` |
| **Self-Reconciliation (EOD Check)** | Endpoint `/api/v1/system/reconcile` menghitung ulang seluruh saldo dari agregasi `ledger_lines` lalu mencocokkannya dengan `cached_balance` serta keseimbangan global buku besar. | `src/server/ledger/ledger.service.ts` |
| **Smart Receipt Security & Fallback** | Validasi *magic bytes* file gambar (JPEG/PNG/WebP), deteksi struk duplikat berbasis SHA-256 + heuristik, *private authenticated image serving*, validasi matematis subtotal+pajak, auto-fallback model Gemini, dan fallback input manual. | `src/server/receipts/` |
| **Security & Audit Trail** | JWT *HttpOnly Secure Cookie*, *sliding-window rate limiter*, *log masking* otomatis untuk field sensitif, proteksi *CSV Formula Injection*, dan tabel `audit_logs` permanen. | `src/server/audit/`, `src/server/lib/` |

---

## Arsitektur Sistem

```mermaid
flowchart LR
    U["User (Browser / Mobile PWA)"] --> UI["Next.js App Router (UI & Client Components)"]
    UI --> API["Next.js Route Handlers (/api/v1/* + Zod Validation)"]

    API --> AUTH["Auth, PIN & Rate Limit"]
    API --> LEDGER["Core Double-Entry Ledger Engine (Decimal.js)"]
    API --> REC["Smart Receipt Scanner Service"]
    API --> ANALYTICS["Analytics, Budgets & Safe CSV"]

    LEDGER --> DB[("Supabase PostgreSQL (ACID + Row Locking)")]
    ANALYTICS --> DB
    AUTH --> DB

    REC --> OBJ[("Private Receipt Storage")]
    REC --> AI["Gemini Vision AI (@google/genai Interactions API + Auto-Fallback)"]
    REC --> DB
```

---

## Fitur Utama (MVP v1.0)

1. **Multi-Wallet & Chart of Accounts (CoA):** Bank (`ASSET`), E-Wallet (`ASSET`), Tunai (`ASSET`), Kartu Kredit dengan batas limit (`LIABILITY`), serta kategori `INCOME` & `EXPENSE` yang otomatis di-seed saat registrasi. Saldo awal dicatat lewat jurnal `Opening Balance Equity`.
2. **Core Ledger Transactions:** Catat Pengeluaran (mendukung **Split Multi-Kategori**), Pemasukan, Transfer Antar Dompet (+ biaya admin bank), inspeksi baris Debit/Kredit setiap jurnal, dan **Reversal**.
3. **Smart Receipt Scanner (Gemini AI):** Unggah atau foto struk belanja → ekstraksi otomatis merchant, tanggal, daftar item, pajak/PPN/service charge, total akhir, saran kategori, serta ringkasan 1 kalimat → *Human-in-the-loop Review UI* sebelum diposting ke Ledger.
4. **Dashboard Ringkasan & Budgeting:** Net Worth, Cashflow bulanan + perbandingan *Month-over-Month*, Donut Chart per kategori, Area Chart tren harian, Top 5 Merchant, Budget bulanan (`SAFE` / `WARNING` / `OVERBUDGET`), dan **Export CSV**.
5. **Keamanan & Audit Trail:** Pengaturan PIN transaksi 6 digit, cek rekonsiliasi buku besar 1-klik, dan riwayat aktivitas keamanan lengkap.

---

## Tech Stack

* **Framework:** Next.js 15 (App Router Fullstack) + TypeScript (Strict Mode)
* **Database & ORM:** Supabase PostgreSQL + Prisma ORM (`Decimal(19, 2)` + Raw SQL `FOR UPDATE`)
* **Monetary Math & Validation:** `decimal.js` + `zod`
* **Auth & Security:** `bcryptjs`, `jose` (JWT HttpOnly Cookie), custom sliding-window rate limiter
* **AI Receipt Scanner:** `@google/genai` (Interactions API + Structured JSON Output, `store: false`, fallback chain `gemini-4-hydrogen` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`)
* **UI & Charts:** Tailwind CSS v4, Recharts, Lucide React
* **Testing & CI:** Vitest (Unit + PostgreSQL Concurrency Tests) & GitHub Actions

---

## Bukti Pengujian (*Banking-Grade Test Suite*)

Seluruh logika akuntansi, keamanan, *race condition*, dan *idempotency* telah diuji otomatis memakai Vitest:

* **Unit Tests (`npm test`):**
  * `tests/unit/normal-balance.test.ts` — 5 tes (*normal balance* 5 tipe akun, bebas *floating-point error*, penolakan jurnal tidak seimbang).
  * `tests/unit/receipt-validator.test.ts` — 6 tes (validasi *magic bytes* anti-file palsu, konsistensi matematis struk, *confidence check*, ringkasan otomatis).
  * `tests/unit/security.test.ts` — 3 tes (*password/PIN bcrypt*, *rate limiter*, *CSV Formula Injection*).
* **PostgreSQL Concurrency & Idempotency Tests (`RUN_INTEGRATION_TESTS=true npm test`):**
  * **Race Condition Test:** Saldo awal Rp100.000 ditembak **10 request pengeluaran Rp20.000 secara paralel** → tepat **5 transaksi sukses**, **5 ditolak (`InsufficientBalanceError`)**, saldo akhir tepat **Rp0**, dan `reconcileUserLedger()` melaporkan **0 selisih (`HEALTHY`)**.
  * **Idempotency Test:** **5 request paralel** dengan `Idempotency-Key` yang sama → tepat **1 jurnal** tercatat di PostgreSQL.

---

## Menjalankan di Lokal

### 1. Clone & Install
```bash
git clone https://github.com/ZeroCG01/saku-ledger.git
cd saku-ledger
npm install
```

### 2. Konfigurasi `.env`
Salin `.env.example` menjadi `.env`:
```bash
cp .env.example .env
```
Isi variabel berikut di `.env`:
* `DATABASE_URL` — Supabase Transaction Pooler URI (port `6543`, `?pgbouncer=true`)
* `DIRECT_URL` — Supabase Session Pooler / Direct URI (port `5432`)
* `JWT_SECRET` — generate dengan `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
* `GEMINI_API_KEY` — API Key gratis dari [Google AI Studio](https://aistudio.google.com/apikey)

### 3. Sinkronkan Skema Database & (Opsional) Seed Akun Demo
```bash
npm run db:push
npm run db:seed
```
> Akun demo dari `db:seed`: email `demo@sakuledger.id` • password `DemoBank#2026` • PIN `123456`.

### 4. Jalankan Aplikasi & Pengujian
```bash
# Development server (http://localhost:3000)
npm run dev

# Unit tests
npm test

# Unit + Live PostgreSQL Concurrency & Idempotency tests (PowerShell)
$env:RUN_INTEGRATION_TESTS="true"; npm test
```

---

## Dokumentasi & Roadmap Lanjutan (V2 – V4)

Lihat dokumen lengkap di:
* [PRD.md](./PRD.md) — Spesifikasi produk, ERD, dan **Roadmap V2–V4** (*E-Statement Bank Reconciliation*, *EOD Automated Batch Job*, *KPR & Loan Amortization + DSR*, *Spending Anomaly / Mini Fraud Alert*, *Shared Wallet Maker-Checker Approval*, dan *Sandbox Payment Gateway Webhook*).
* [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) — Arsitektur teknis, kontrak API, dan rencana implementasi bertahap.
