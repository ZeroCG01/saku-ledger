# Product Requirements Document (PRD): SakuLedger

> **Tagline:** Personal Finance & Smart Receipt Tracker dengan Arsitektur *Mini Core Banking*  
> **Versi:** v1.1 (Confirmed Stack: TypeScript + Next.js Fullstack + PostgreSQL + Gemini API)  
> **Tujuan Ganda:** (1) Dipakai pribadi sehari-hari untuk mengelola seluruh dompet dan pengeluaran, (2) Portofolio kelas *banking-grade* untuk melamar ke industri perbankan / *fintech*.

---

## 1. Latar Belakang & Masalah

Aplikasi pencatatan keuangan pribadi biasa umumnya hanya menyimpan tabel transaksi sederhana (`nominal`, `kategori`, `tanggal`) lalu melakukan `UPDATE saldo` secara langsung. Pendekatan ini memiliki dua kelemahan:
1. **Dari sisi pengguna pribadi:** Pencatatan manual satu per satu terasa melelahkan sehingga sering berhenti di tengah jalan, serta sulit melacak mutasi transfer antar rekening/e-wallet tanpa membuat laporan pengeluaran jadi kacau (terhitung ganda).
2. **Dari sisi portofolio perbankan:** Aplikasi CRUD sederhana tidak membuktikan pemahaman kandidat terhadap standar rekayasa perangkat lunak perbankan seperti *double-entry bookkeeping*, integritas data (*ACID*), pencegahan transaksi ganda (*idempotency*), *audit trail*, dan keamanan data finansial.

**Solusi:** Membangun **SakuLedger**, aplikasi manajemen keuangan pribadi berbasis **Next.js + TypeScript** yang **mudah dipakai harian** (cukup foto/upload struk → otomatis diringkas & dikategorikan lewat Gemini Vision AI), tetapi di balik layar menggunakan **mesin buku besar (*Double-Entry Ledger*) berstandar perbankan**.

---

## 2. Target Pengguna & Nilai Jual Portofolio

| Persona | Kebutuhan Utama | Ukuran Keberhasilan |
| :--- | :--- | :--- |
| **Pengguna Pribadi (Anda)** | Mencatat pemasukan, pengeluaran, dan transfer antar bank/e-wallet dengan cepat (termasuk lewat foto struk), serta melihat ringkasan pengeluaran per kategori. | Waktu catat transaksi dari struk < 15 detik; saldo di aplikasi selalu cocok 100% dengan saldo nyata di rekening. |
| **Recruiter / Engineering Manager Bank** | Menilai pemahaman kandidat tentang sistem finansial: akurasi uang, *concurrency*, keamanan, *traceability*, dan *clean architecture*. | Repo memiliki desain *double-entry*, *idempotency*, *audit log*, tes *concurrency*, dan dokumentasi arsitektur yang jelas. |

---

## 3. Prinsip *Banking-Grade* yang Diterapkan

> [!IMPORTANT]
> Lima prinsip di bawah ini adalah pembeda utama SakuLedger dari proyek "expense tracker" biasa dan wajib dipertahankan sejak versi MVP.

1. **Double-Entry Bookkeeping:** Setiap transaksi menciptakan minimal 2 baris jurnal (*debit* dan *kredit*) dengan total `SUM(debit) == SUM(credit)`. Transfer antar rekening tidak akan pernah salah tercatat sebagai pengeluaran.
2. **Immutable Ledger & Reversal:** Transaksi yang sudah berstatus `POSTED` **tidak boleh di-`UPDATE` atau di-`DELETE`**. Koreksi kesalahan dilakukan dengan membuat transaksi pembalik (*reversal*) agar jejak historis tetap utuh.
3. **Zero Floating-Point Arithmetic:** Seluruh perhitungan uang menggunakan tipe data eksak (`NUMERIC(19,2)` di PostgreSQL dan `Decimal.js` di TypeScript — **bukan** JavaScript `number` / `float`) untuk mencegah *rounding error*.
4. **Idempotency & Concurrency Control:** Setiap mutasi wajib membawa `Idempotency-Key` untuk mencegah transaksi ganda akibat *double-click* atau *retry* jaringan, serta *row-level locking* (`SELECT ... FOR UPDATE`) saat mengubah saldo.
5. **Audit Trail & Security by Design:** Setiap aksi sensitif dicatat ke `audit_logs` (*who, what, when, IP/device, metadata*), didukung *HttpOnly cookies*, PIN transaksi, validasi schema ketat (`Zod`), *rate limiting*, dan *log masking*.

---

## 4. Arsitektur & Alur Sistem

### 4.1 Arsitektur Tingkat Tinggi (Next.js Fullstack)

```mermaid
flowchart LR
    U["User (Browser / Mobile PWA)"] --> UI["Next.js App Router (UI & Client Components)"]
    UI --> API["Next.js Route Handlers (/api/v1/* + Zod Validation)"]

    API --> AUTH["Auth & Security Service (JWT/Session, PIN, Rate Limit)"]
    API --> LEDGER["Core Double-Entry Ledger Service (Decimal.js)"]
    API --> REC["Receipt Scanner Service"]
    API --> ANALYTICS["Summary & Budgeting Service"]

    LEDGER --> DB[("PostgreSQL (ACID + Row Locking via Prisma)")]
    ANALYTICS --> DB
    AUTH --> DB

    REC --> OBJ[("Private Receipt Storage (Local / S3 / R2)")]
    REC --> AI["Gemini API Free Tier (gemini-2.5-flash Structured JSON)"]
    REC --> DB
```

### 4.2 Alur Scan Struk hingga Tercatat di Ledger

```mermaid
sequenceDiagram
    participant U as Pengguna
    participant API as Next.js API Route
    participant ST as Private Storage
    participant AI as Gemini Vision API
    participant LE as Core Ledger Service
    participant DB as PostgreSQL

    U->>API: Upload foto struk (JPG/PNG/WebP)
    API->>API: Validasi file (ukuran, tipe MIME, magic bytes, SHA-256)
    API->>ST: Simpan gambar struk ke storage privat
    API->>AI: Kirim gambar + JSON Schema ekstraksi & daftar kategori user
    AI-->>API: JSON terstruktur (merchant, item, pajak, total, kategori, summary)
    API->>API: Validasi matematis subtotal/pajak & cek duplikasi struk
    API->>DB: Simpan status DRAFT di tabel receipts
    API-->>U: Tampilkan hasil ringkasan untuk dicek pengguna

    Note over U: Human-in-the-loop: pengguna koreksi bila perlu & pilih dompet sumber

    U->>API: Konfirmasi & Posting (dengan Idempotency-Key)
    API->>LE: Buat Journal Entry (Debit: Expense Category, Kredit: Wallet)
    LE->>DB: BEGIN TX -> Lock Accounts (ORDER BY id ASC FOR UPDATE) -> Cek Saldo -> Insert Journal & Lines -> COMMIT
    LE->>DB: Update receipt status = POSTED & simpan Audit Log
    API-->>U: Transaksi sukses & saldo + ringkasan diperbarui
```

---

## 5. Spesifikasi Fitur MVP (Versi 1.0)

### Modul 1: Autentikasi, Keamanan & Audit Trail
* **Registrasi & Login:** Email + password (hash `bcryptjs` / `argon2`), JWT disimpan di **HttpOnly Secure Cookie** (mencegah pencurian token via XSS).
* **PIN Transaksi (Opsional/Toggle):** Konfirmasi PIN 6 digit (di-hash) untuk aksi sensitif seperti *reversal* transaksi atau ekspor data.
* **Audit Trail:** Mencatat login, perubahan profil/dompet, posting transaksi, *reversal*, dan kegagalan otentikasi. Pengguna dapat melihat halaman **Riwayat Aktivitas Keamanan**.

### Modul 2: Manajemen Dompet & *Chart of Accounts* (CoA)
Setiap akun di sistem memiliki tipe akuntansi standar (`ASSET`, `LIABILITY`, `EQUITY`, `INCOME`, `EXPENSE`):
* **Dompet Pribadi (`ASSET` / `LIABILITY`):** Rekening Bank (BCA, Mandiri, Jago, dll.), E-Wallet (GoPay, OVO, Dana), Tunai, dan Kartu Kredit (sebagai `LIABILITY`).
* **Kategori Pemasukan (`INCOME`):** Gaji, Bonus, Freelance, Bunga/Dividen, Lainnya.
* **Kategori Pengeluaran (`EXPENSE`):** Makanan & Minuman, Transportasi, Belanja Harian, Tagihan & Utilitas, Kesehatan, Hiburan, Pendidikan, Biaya Admin Bank, Lainnya (bisa dikustomisasi).
* **Saldo Awal (*Opening Balance*):** Saat menambah dompet baru dengan saldo awal, sistem otomatis membuat jurnal `Debit: Wallet` / `Kredit: Opening Balance Equity`.

### Modul 3: Core Double-Entry Ledger (Transaksi)
1. **Catat Pengeluaran (*Expense*):** `Debit: Akun Kategori Pengeluaran` | `Kredit: Akun Dompet`.
2. **Catat Pemasukan (*Income*):** `Debit: Akun Dompet` | `Kredit: Akun Kategori Pemasukan`.
3. **Transfer Antar Dompet (*Internal Transfer*):** `Debit: Dompet Tujuan` | `Kredit: Dompet Sumber`. Jika ada biaya admin bank (mis. Rp2.500 BI-FAST), tercatat sebagai baris ketiga yang terpisah:
   * `Debit: Dompet Tujuan` (Rp100.000)
   * `Debit: Beban Admin Bank` (Rp2.500)
   * `Kredit: Dompet Sumber` (Rp102.500)
4. **Pembatalan / Koreksi (*Reversal*):** Membuat jurnal pembalik otomatis dengan referensi `reversed_journal_id` sehingga histori asli tidak hilang.
5. **Validasi Bisnis:**
   * Dompet bertipe `ASSET` tidak boleh minus (*overdraft protection*), kecuali dompet bertipe `LIABILITY` (Kartu Kredit) yang memiliki batas limit.
   * Wajib lolos pengecekan `Idempotency-Key`.

### Modul 4: Smart Receipt Scanner & Auto-Categorization
* **Input:** Upload atau ambil foto langsung dari kamera HP (JPG, PNG, WebP, maks 5 MB).
* **Ekstraksi Otomatis (Gemini API Free Tier):**
  * Nama merchant / toko (mis. *Indomaret*, *Fore Coffee*, *Pertamina*).
  * Tanggal & jam transaksi.
  * Rincian item (*line items*: nama barang, qty, harga satuan).
  * Subtotal, diskon, pajak/PPN/PB1, *service charge*, dan **Total Akhir**.
  * **Auto-Categorization:** Otomatis memetakan ke kategori pengeluaran milik user disertai *confidence score*.
  * **Smart Summary:** Menampilkan ringkasan singkat yang mudah dibaca, misalnya: *"Rp67.100 di Fore Coffee (2 item + PPN) → Kategori: Makanan & Minuman"*.
* **Deteksi Struk Duplikat:** Peringatan jika file hash (SHA-256) sama atau kombinasi `(merchant + total + tanggal)` sudah pernah di-posting.
* **Review & Konfirmasi (*Human-in-the-Loop*):** Pengguna tetap bisa mengoreksi angka/kategori/item, memilih dompet pembayaran, lalu menekan **Simpan ke Ledger**.
* **Multi-Kategori dalam 1 Struk (*Split Expense*):** Mendukung 1 struk supermarket dibagi ke 2 kategori (mis. Rp120.000 ke `Belanja Harian`, Rp30.000 ke `Kesehatan`), yang secara alami didukung oleh *multi-line double-entry*.
* **Graceful Fallback:** Jika kuota Gemini Free Tier sedang habis atau API lambat/timeout, pengguna tetap bisa menyimpan gambar struk dan mengisi nominal/kategori secara manual tanpa error yang menghambat pemakaian.
* **Bukti Transaksi:** Gambar struk tersimpan aman dan hanya dapat diakses lewat endpoint terautentikasi.

### Modul 5: Dashboard Ringkasan Pengeluaran & Budgeting
* **Kartu Ringkasan Periode (Harian / Mingguan / Bulanan / Custom):**
  * Total Kekayaan Bersih (*Net Worth* = Total Asset − Total Liability).
  * Total Pemasukan, Total Pengeluaran, dan Arus Kas Bersih (*Net Cashflow*).
  * Persentase perubahan dibanding bulan sebelumnya (*Month-over-Month*).
* **Visualisasi Pengeluaran:**
  * **Breakdown per Kategori** (Donut/Bar chart + tabel nominal & persentase).
  * **Tren Pengeluaran Harian/Bulanan** (Line/Area chart).
  * **Top 5 Merchant** dengan pengeluaran terbesar bulan berjalan.
* **Budgeting Bulanan:**
  * Atur batas anggaran per kategori (mis. `Makanan & Minuman` maks Rp2.000.000/bulan).
  * Indikator status warna: Aman (< 75%), Peringatan (75%–99%), dan Overbudget (≥ 100%).
* **Ekspor Laporan:** Unduh mutasi & ringkasan bulanan ke format **CSV**.

---

## 6. Model Data Inti (ERD)

```mermaid
erDiagram
    USERS ||--o{ ACCOUNTS : owns
    USERS ||--o{ JOURNAL_ENTRIES : creates
    USERS ||--o{ RECEIPTS : uploads
    USERS ||--o{ BUDGETS : sets
    USERS ||--o{ AUDIT_LOGS : triggers

    ACCOUNTS ||--o{ LEDGER_LINES : has
    JOURNAL_ENTRIES ||--|{ LEDGER_LINES : contains
    JOURNAL_ENTRIES ||--o| JOURNAL_ENTRIES : reverses
    RECEIPTS ||--o| JOURNAL_ENTRIES : posts_to
    RECEIPTS ||--o{ RECEIPT_ITEMS : extracts
    ACCOUNTS ||--o{ BUDGETS : tracks

    USERS {
        uuid id PK
        string email UK
        string name
        string password_hash
        string pin_hash
        timestamp created_at
    }
    ACCOUNTS {
        uuid id PK
        uuid user_id FK
        string name
        string slug
        string type "ASSET|LIABILITY|EQUITY|INCOME|EXPENSE"
        string currency "IDR"
        decimal cached_balance
        decimal credit_limit
        boolean is_active
    }
    JOURNAL_ENTRIES {
        uuid id PK
        uuid user_id FK
        string idempotency_key UK
        string entry_type "EXPENSE|INCOME|TRANSFER|REVERSAL|OPENING"
        string status "POSTED|REVERSED"
        uuid reversed_journal_id FK
        string description
        timestamp transaction_date
        timestamp created_at
    }
    LEDGER_LINES {
        uuid id PK
        uuid journal_entry_id FK
        uuid account_id FK
        string direction "DEBIT|CREDIT"
        decimal amount
    }
    RECEIPTS {
        uuid id PK
        uuid user_id FK
        uuid journal_entry_id FK
        string file_path
        string file_hash
        string merchant_name
        decimal extracted_total
        uuid suggested_category_id FK
        float confidence_score
        string summary_text
        string status "DRAFT|POSTED|REJECTED"
        jsonb raw_extraction
    }
    RECEIPT_ITEMS {
        uuid id PK
        uuid receipt_id FK
        string item_name
        int quantity
        decimal unit_price
        decimal total_price
    }
    BUDGETS {
        uuid id PK
        uuid user_id FK
        uuid category_account_id FK
        string period_month "YYYY-MM"
        decimal limit_amount
    }
    AUDIT_LOGS {
        uuid id PK
        uuid user_id FK
        string action
        string entity_type
        uuid entity_id
        jsonb metadata
        string ip_address
        timestamp created_at
    }
```

---

## 7. Kebutuhan Non-Fungsional (Standar Perbankan)

| Aspek | Target / Standar |
| :--- | :--- |
| **Integritas Data** | 100% jurnal harus seimbang (`debit == credit`). Tersedia tombol/endpoint rekonsiliasi untuk memverifikasi `cached_balance == SUM(ledger_lines)`. |
| **Keamanan** | HttpOnly Cookie Auth, validasi *magic bytes* pada upload file, *rate limiting* di endpoint auth & scan struk, proteksi SQLi/XSS, tidak ada kebocoran token/PIN di log. |
| **Reliabilitas** | Jika Gemini API sedang *rate-limited* atau *timeout* (> 12 detik), aplikasi otomatis *fallback* ke form input manual tanpa menghilangkan gambar struk yang sudah diunggah. |
| **Performa** | Posting transaksi < 200 ms; Scan & ekstraksi struk < 6 detik; Dashboard summary < 300 ms. |
| **Observability** | *Structured JSON logging* dengan `request_id` pada setiap request API. |

---

## 8. Roadmap Fitur Masa Depan (Post-MVP / V2 – V4)

Bagian ini dirancang agar aplikasi terus berkembang sekaligus memperkaya topik diskusi saat wawancara teknis perbankan.

### Fase V2: Operasional Bank & Rekonsiliasi (Prioritas Tinggi)
1. **E-Statement Parser & Bank Reconciliation:**
   * Upload file mutasi bank (CSV/PDF dari BCA, Mandiri, Jago, atau e-wallet).
   * Sistem mencocokkan otomatis (*auto-matching*) transaksi di e-statement dengan catatan di ledger berdasarkan tanggal, nominal, dan deskripsi.
   * Menampilkan daftar **Matched**, **Missing in Ledger** (lupa dicatat), dan **Discrepancy** (nominal beda) — persis proses rekonsiliasi operasional bank.
2. **End-of-Day (EOD) Automated Integrity Job:**
   * *Scheduled cron job* harian yang mengecek keseimbangan seluruh buku besar, memverifikasi `cached_balance` vs total `ledger_lines`, dan membuat laporan *health check* harian.
3. **Recurring Transactions & Subscription Tracker:**
   * Deteksi otomatis pengeluaran berulang (Netflix, Spotify, internet, cicilan) dan pengingat H-3 sebelum jatuh tempo.

### Fase V3: Kredit, Risiko & Kecerdasan Finansial
4. **Loan, PayLater & KPR Amortization Manager:**
   * Pelacak cicilan dengan kalkulator bunga *flat*, *efektif/anuitas*, serta simulasi skema KPR (*fixed* ke *floating*) dan *extra payment*.
   * Indikator kesehatan **Debt Service Ratio (DSR)** (rasio total cicilan bulanan terhadap penghasilan, dengan ambang sehat bank ≤ 30%–35%).
5. **Spending Anomaly & Mini Fraud-Alert Engine:**
   * Menganalisis pola pengeluaran 3 bulan terakhir; memberi peringatan otomatis jika ada transaksi jauh di atas kebiasaan (mis. > 3x standar deviasi kategori) atau lonjakan pengeluaran harian drastis.
6. **Multi-Currency Wallet & FX Gain/Loss:**
   * Mendukung dompet mata uang asing (USD, SGD, JPY) dengan pencatatan kurs transaksi dan selisih kurs terealisasi (*realized FX gain/loss*).
7. **AI Financial Insights & Natural Language Query:**
   * Ringkasan naratif bulanan otomatis (*"Pengeluaran makan di luar naik 28% bulan ini, paling banyak di akhir pekan"*) dan fitur tanya-jawab data keuangan pribadi.

### Fase V4: Kolaborasi & Simulasi Ekosistem Perbankan
8. **Shared Wallet / Kas Bersama dengan *Maker-Checker Approval*:**
   * Cocok untuk keuangan keluarga/pasangan atau kas komunitas.
   * Pengeluaran di atas nominal tertentu membutuhkan persetujuan anggota lain (**Maker-Checker workflow** — pola wajib di *Corporate Banking*).
9. **Sandbox Payment Gateway & Webhook Simulation:**
   * Integrasi *sandbox* Midtrans/Xendit untuk simulasi *top-up* dompet, lengkap dengan verifikasi *HMAC signature*, *transaction state machine* (`PENDING` → `SETTLED`/`EXPIRED`/`FAILED`), dan *retry handling*.
10. **Smart Merchant Rules Engine (Self-Learning Categorizer):**
    * Jika pengguna mengoreksi kategori dari AI (mis. *Tokopedia* diubah dari `Belanja` ke `Elektronik`), sistem mengingat aturan tersebut agar ke depan klasifikasi bisa langsung instan tanpa memanggil LLM (hemat kuota & lebih cepat).
