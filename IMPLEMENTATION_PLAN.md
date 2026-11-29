# Implementation Plan: SakuLedger (TypeScript + Next.js Edition)

Dokumen ini adalah rencana teknis langkah demi langkah untuk membangun **SakuLedger (MVP v1.0)** berdasarkan [PRD.md](./PRD.md) menggunakan **TypeScript + Next.js (App Router Fullstack)**, **PostgreSQL**, **Prisma**, dan **Gemini API (Free Tier)**.

---

## 1. Tech Stack Final

| Lapisan | Teknologi | Alasan Pemilihan |
| :--- | :--- | :--- |
| **Framework Fullstack** | **Next.js (App Router) + TypeScript** | Satu codebase rapi (UI + Backend API Route Handlers), selinear dengan keahlian JS/TS, mudah di-deploy, dan mendukung tampilan responsif/PWA untuk dipakai di HP. |
| **Database** | **PostgreSQL 16** (lokal via Docker atau cloud gratis seperti Neon / Supabase) | Standar industri perbankan untuk transaksi **ACID**, tipe data `NUMERIC(19,2)`, dan *row-level locking* (`SELECT ... FOR UPDATE`). |
| **ORM & Migrations** | **Prisma ORM** + Raw SQL untuk *row locking* | Type-safe penuh dengan TypeScript, migrasi terstruktur, dan mendukung `$transaction` + `$queryRaw` untuk penguncian baris ala perbankan. |
| **Monetary Arithmetic** | **`decimal.js`** (bawaan Prisma `Decimal`) | Menghindari bug *floating-point* JavaScript (`0.1 + 0.2 !== 0.3`). |
| **Validasi Request** | **Zod** | Validasi skema ketat di setiap API Route Handler + inferensi tipe TypeScript otomatis. |
| **Auth & Security** | **`bcryptjs` + `jose` (JWT HttpOnly Cookie)** | Aman, ringan, kompatibel dengan Next.js Middleware & Route Handlers. |
| **Smart Receipt Scanner** | **Google Gemini API (`@google/genai`) — Free Tier (`gemini-2.5-flash`)** | Mendukung multimodal (gambar struk langsung) + *Structured JSON Output* yang sangat akurat untuk struk kasir Indonesia. |
| **Styling & Charts** | **Tailwind CSS + Lucide Icons + Recharts** | UI bersih, modern, cepat dikembangkan, dan nyaman di layar HP. |
| **Testing** | **Vitest** | Sangat cepat untuk unit test akuntansi, idempotency, dan *concurrency test*. |

---

## 2. Catatan Penting Penggunaan Gemini API (Free Tier)

* **Bisa pakai versi gratis?** Ya! Cukup buat API key di **Google AI Studio** tanpa kartu kredit. Model `gemini-2.5-flash` (atau `gemini-2.5-flash-lite`) mendukung *image input* + *structured JSON output* di Free Tier.
* **Cukup untuk pemakaian pribadi?** Sangat cukup — pemakaian harian (5–20 struk/hari) jauh di bawah kuota harian Free Tier.
* **Best Practice Perbankan & Privasi:**
  1. Simpan `GEMINI_API_KEY` **hanya di server** (`.env.local`, jangan pernah pakai prefix `NEXT_PUBLIC_`).
  2. Terapkan **per-user rate limit** pada endpoint `/api/v1/receipts/scan` (mis. maks 15 scan/jam) agar kuota gratis aman.
  3. Terapkan **graceful fallback**: jika kuota habis (HTTP 429) atau timeout, tetap simpan file struk dan kembalikan draft kosong agar pengguna bisa input manual tanpa error.
  4. Catat di dokumentasi arsitektur bahwa di lingkungan produksi bank nyata, data sensitif harus memakai *Paid Tier / Vertex AI Enterprise* (agar data tidak dipakai untuk pelatihan model) atau *on-premise OCR*. Ini poin plus besar saat wawancara bank!

---

## 3. Struktur Folder Proyek (Clean Architecture di Next.js)

Pemisahan antara **HTTP layer** (`app/api`) dan **Domain/Core Banking logic** (`server/`) membuat logika finansial mudah diuji (*unit & concurrency test*) dan mudah dipindahkan ke microservice terpisah (mis. NestJS/Go) di masa depan:

```text
SakuLedger/
├── PRD.md
├── IMPLEMENTATION_PLAN.md
├── docker-compose.yml              # PostgreSQL 16 untuk dev lokal
├── prisma/
│   ├── schema.prisma               # Definisi model ERD & index
│   └── seed.ts                     # Akun demo & transaksi sample
├── storage/
│   └── receipts/                   # Penyimpanan lokal privat (gitignored)
├── src/
│   ├── app/
│   │   ├── (auth)/                 # Halaman login & register
│   │   ├── (dashboard)/            # Halaman utama: Dashboard, Wallets, Scan Struk, Ledger, Budget, Audit
│   │   └── api/v1/                 # Next.js Route Handlers (HTTP + Zod validation)
│   │       ├── auth/
│   │       ├── accounts/
│   │       ├── transactions/
│   │       ├── receipts/
│   │       ├── analytics/
│   │       ├── budgets/
│   │       ├── audit-logs/
│   │       └── system/reconcile/
│   ├── server/                     # Core Business Logic (framework-agnostic)
│   │   ├── db/                     # Prisma client singleton
│   │   ├── auth/                   # Password hash, JWT cookie, PIN verify
│   │   ├── ledger/                 # Core Double-Entry Engine, locking, reversal, reconcile
│   │   ├── receipts/               # File validation, SHA-256 hash, Gemini Vision extractor
│   │   ├── analytics/              # Aggregation queries & CSV export
│   │   ├── audit/                  # Audit trail writer & log masking
│   │   └── lib/                    # Rate limiter, error classes, structured logger
│   ├── components/                 # Komponen UI reusable (Charts, ReceiptReviewForm, Modal)
│   └── lib/                        # Helper frontend (format Rupiah, API client + Idempotency-Key)
└── tests/
    ├── unit/                       # Tes akuntansi, validasi struk, normal balance
    └── integration/                # Tes concurrency (race condition), idempotency, reconcile
```

---

## 4. Desain Inti Core Ledger Engine (PostgreSQL + Prisma)

### 4.1 Aturan *Normal Balance*
* **`ASSET` & `EXPENSE`:** `DEBIT` = `+amount`, `CREDIT` = `-amount`.
* **`LIABILITY`, `EQUITY`, `INCOME`:** `CREDIT` = `+amount`, `DEBIT` = `-amount`.

### 4.2 Alur Transaksi Aman dari *Race Condition* & *Deadlock*
Di dalam `src/server/ledger/ledger.service.ts`:
1. Validasi jumlah baris ≥ 2, semua `amount > 0`, dan `SUM(debit) === SUM(credit)` menggunakan `Decimal`.
2. Cek apakah `(userId, idempotencyKey)` sudah ada di `journal_entries`. Jika sudah ada, langsung kembalikan data jurnal lama (**idempotent**).
3. Mulai `prisma.$transaction(async (tx) => { ... })`:
   * Kumpulkan semua `accountId` unik dari `lines`, lalu urutkan secara ascending (`ORDER BY id ASC`) untuk **mencegah deadlock**.
   * Kunci baris akun di PostgreSQL:
     ```sql
     SELECT id, type, cached_balance, credit_limit, is_active
     FROM accounts
     WHERE id = ANY($1::uuid[]) AND user_id = $2::uuid
     ORDER BY id ASC
     FOR UPDATE
     ```
   * Hitung saldo baru masing-masing akun dengan `Decimal`. Tolak transaksi jika dompet bertipe `ASSET` menjadi `< 0` atau `LIABILITY` melebihi `credit_limit`.
   * Insert ke `journal_entries` dan `ledger_lines`.
   * Update `cached_balance` pada tabel `accounts`.
   * Insert catatan ke `audit_logs`.
4. Commit transaksi secara atomik.

---

## 5. Kontrak API (Next.js Route Handlers)

### Auth & Security
* `POST /api/v1/auth/register` — Daftar user + otomatis buat kategori bawaan & akun `Opening Balance Equity`.
* `POST /api/v1/auth/login` — Set `HttpOnly` JWT cookie.
* `POST /api/v1/auth/logout` — Hapus cookie + catat audit log.
* `POST /api/v1/auth/pin` — Atur/ubah PIN transaksi 6 digit.
* `GET  /api/v1/audit-logs` — Daftar aktivitas keamanan user.

### Accounts / Wallets & Categories
* `GET  /api/v1/accounts?type=ASSET` — Ambil daftar dompet atau kategori.
* `POST /api/v1/accounts` — Tambah dompet baru (opsional `openingBalance` → otomatis posting jurnal `OPENING`).
* `PATCH /api/v1/accounts/[id]` — Ubah nama/status aktif (saldo **tidak** bisa diedit langsung).

### Core Ledger Transactions (Wajib Header `Idempotency-Key`)
* `POST /api/v1/transactions/expense` — Catat pengeluaran (mendukung multi-kategori / *split expense*).
* `POST /api/v1/transactions/income` — Catat pemasukan.
* `POST /api/v1/transactions/transfer` — Transfer antar dompet + opsional `adminFee`.
* `POST /api/v1/transactions/[id]/reverse` — Reversal jurnal (wajib verifikasi PIN bila aktif).
* `GET  /api/v1/transactions` — Riwayat mutasi dengan filter tanggal, dompet, kategori, pencarian, dan pagination.

### Smart Receipt Scanner
* `POST /api/v1/receipts/scan` — Upload gambar struk → validasi *magic bytes* & SHA-256 → simpan ke `storage/receipts/` → panggil Gemini Vision API → simpan `DRAFT` → kembalikan JSON ekstraksi + `summary_text` + `isPossibleDuplicate`.
* `GET  /api/v1/receipts/[id]/image` — Serve gambar struk secara privat (hanya pemilik struk yang boleh akses).
* `POST /api/v1/receipts/[id]/confirm` — Konfirmasi hasil edit + pilih dompet sumber + `Idempotency-Key` → otomatis posting ke Ledger Engine.

### Analytics, Budgeting & Reconciliation
* `GET  /api/v1/analytics/summary?month=YYYY-MM` — Net worth, income, expense, net cashflow, MoM delta, breakdown kategori, top 5 merchant, tren harian.
* `GET / PUT /api/v1/budgets?month=YYYY-MM` — Kelola budget bulanan per kategori & progres realisasi.
* `GET  /api/v1/reports/export?month=YYYY-MM` — Unduh mutasi bulanan dalam format CSV.
* `POST /api/v1/system/reconcile` — Verifikasi konsistensi seluruh akun (`cached_balance == SUM(ledger_lines)`).

---

## 6. Rencana Pengerjaan Bertahap (6 Fase)

### Fase 0: Setup Proyek & Infrastruktur Lokal
* Inisialisasi proyek Next.js (App Router, TypeScript, Tailwind CSS, ESLint).
* Buat `docker-compose.yml` untuk PostgreSQL 16 (atau siapkan koneksi ke Neon/Supabase gratis jika tidak pakai Docker).
* Instal dependensi inti: `prisma`, `@prisma/client`, `decimal.js`, `zod`, `bcryptjs`, `jose`, `@google/genai`, `lucide-react`, `recharts`, `vitest`.
* Tulis `prisma/schema.prisma`, jalankan migrasi awal, dan siapkan `.env.example`.

### Fase 1: Auth, Default Chart of Accounts & Audit Trail
* Implementasi register, login, logout, dan proteksi route lewat Next.js Middleware.
* Auto-seed kategori standar Indonesia (`Makanan & Minuman`, `Transportasi`, `Belanja Harian`, `Tagihan & Utilitas`, `Kesehatan`, `Hiburan`, `Biaya Admin Bank`, `Gaji`, `Freelance`, `Opening Balance Equity`).
* Implementasi `audit.service.ts` dan halaman **Keamanan & Audit Log**.

### Fase 2: Core Double-Entry Ledger Engine & Manajemen Dompet
* Implementasi `ledger.service.ts` lengkap dengan `Decimal`, `Idempotency-Key`, `FOR UPDATE` locking, *overdraft protection*, *transfer + admin fee*, *reversal*, dan *reconcile*.
* Bangun UI **Dompet Saya** (tambah bank/e-wallet/tunai/kartu kredit) & form **Catat Transaksi / Transfer / Reversal**.
* Tulis unit test & concurrency test di Vitest untuk memastikan 100% bebas *race condition*.

### Fase 3: Smart Receipt Scanner (Gemini API Free Tier) & Review UI
* Implementasi upload file aman (cek tipe, ukuran ≤ 5 MB, *magic bytes*, SHA-256 duplicate check).
* Implementasi `receipt-extractor.service.ts` memakai `@google/genai` (`gemini-2.5-flash`) dengan *Structured Output* (`responseSchema`), validasi subtotal + pajak = total, serta *graceful fallback*.
* Bangun halaman **Scan Struk**: upload/kamera → preview foto + ringkasan otomatis (*"Rp67.100 di Fore Coffee → Makanan & Minuman"*) → form koreksi & *split category* → konfirmasi posting ke Ledger.

### Fase 4: Dashboard Ringkasan Pengeluaran, Budgeting & Ekspor CSV
* Bangun query agregasi bulanan di `analytics.service.ts`.
* Bangun UI Dashboard (kartu Net Worth & Cashflow, Donut Chart kategori, Line Chart tren harian, Top 5 Merchant).
* Implementasi halaman **Budget Bulanan** dengan progress bar & status warna, plus tombol **Export CSV** & **Cek Rekonsiliasi Ledger**.

### Fase 5: Pengujian Final, Deploy & Polish Portofolio
* Jalankan seluruh suite test Vitest (unit + concurrency + idempotency + invariant).
* Uji dengan 10+ struk asli Indonesia (minimarket, kafe, restoran, SPBU).
* Deploy (misal Vercel + Neon PostgreSQL gratis) + lengkapi `README.md` dengan diagram arsitektur, akun demo, dan hasil bukti test concurrency.

---

## 7. Strategi Verifikasi (*Automated & Manual*)

1. **Unit Tests (`tests/unit/`):**
   * Penolakan jurnal tidak seimbang (`debit !== credit`) dan nominal `<= 0`.
   * Verifikasi *normal balance* untuk 5 tipe akun (`ASSET`, `LIABILITY`, `EQUITY`, `INCOME`, `EXPENSE`).
   * Validasi matematis hasil ekstraksi struk & fallback saat Gemini API error.
2. **Integration & Concurrency Tests (`tests/integration/`):**
   * **Race Condition Test:** Saldo awal Rp100.000 ditembak 10 request paralel Rp20.000 → tepat 5 sukses, 5 gagal (saldo tidak cukup), saldo akhir tepat Rp0.
   * **Idempotency Test:** 5 request paralel dengan `Idempotency-Key` sama → tepat 1 jurnal tercipta.
   * **Reconciliation Test:** Setelah rangkaian transaksi & reversal, `reconcile()` melaporkan 0 selisih.
3. **Uji Pakai Pribadi:**
   * Buka aplikasi di browser HP, foto struk belanja sungguhan, cek ringkasan kategori, posting ke dompet, lalu cek dashboard & rekonsiliasi saldo.
