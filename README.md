# NADI — Intelligent Business Operations Platform

**NADI** adalah platform operasi bisnis untuk toko pertanian dan UMKM yang menggabungkan manajemen stok, penjualan, persetujuan pembelian, Purchase Order, laporan otomatis, dan **AI Agent Chat** berbasis LLM. Semua data bisnis disimpan di MySQL, dipisahkan per toko, dan setiap keputusan penting tetap berada di tangan owner.

**Tim:** UI, U nya Unindra

**Anggota tim:**
- Arkadia Putra Pratama Manaf
- Fahri Dwi Kurniawan
- Moch Arif Hidayat
- Muhammad Subhi Sudana

- **Live demo:** https://agsiry.site
- **Repositori:** https://github.com/FahryMcTominay/NADI

## Daftar Isi

1. [Key Features](#key-features)
2. [Tech Stack](#tech-stack)
3. [System Prerequisites](#system-prerequisites)
4. [Environment Variables](#environment-variables)
5. [Getting Started](#getting-started)
6. [Usage Example](#usage-example)
7. [Demo Credentials](#demo-credentials)
8. [License & Acknowledgments](#license--acknowledgments)

## Key Features

- **Multi-toko & peran owner/karyawan** — Owner mendaftar untuk membuat toko baru beserta kode toko; karyawan bergabung memakai kode toko dan menunggu persetujuan owner. Semua kueri difilter berdasarkan `toko_id` dari sesi login.
- **Autentikasi berbasis server** — Registrasi dan reset sandi memakai OTP email, kata sandi di-hash dengan bcrypt, sesi memakai cookie `HttpOnly`, perlindungan CSRF melalui header `X-Requested-With: nadi`, dan pembatasan laju percobaan login/OTP.
- **Manajemen produk & stok** — Kategori, produk, SKU, harga beli/jual, stok minimum, pemasok, penyesuaian stok, pencatatan barang masuk, dan riwayat pergerakan stok.
- **Penjualan & invoice** — Pembuatan invoice mengurangi stok dalam satu transaksi database, status pembayaran Lunas/Belum Lunas, pembatalan oleh owner mengembalikan stok, riwayat penjualan, dan laporan penjualan siap cetak.
- **AI Agent Chat khusus owner** — Chat dengan LLM memakai *tool calling* dan 7 alat baca yang dibatasi per toko: `cari_produk`, `stok_produk`, `produk_menipis`, `ringkasan_penjualan`, `produk_terlaris`, `laporan_bulanan`, dan `hitung_kebutuhan_belanja`. Agent tidak punya alat tulis; rekomendasi pembelian hanya menjadi draf yang harus disetujui owner.
- **Kuota & pengamanan AI** — Batas 20 pertanyaan/akun/hari dan 30 pertanyaan/toko/hari (tanggal WIB), 70 panggilan LLM global/hari, 150.000 token global/hari, jeda 10 detik per akun, batas token per menit, maksimal 3 panggilan LLM per pertanyaan, serta fallback otomatis antarpenyedia LLM.
- **Alur persetujuan & Purchase Order** — Owner dapat menyetujui atau menolak rekomendasi. Persetujuan pembelian otomatis membuat Purchase Order per pemasok dalam transaksi yang sama, dengan dokumen PO siap cetak, kontak pemasok, pengiriman via tautan WhatsApp (`wa.me`), atau email lewat SMTP. Stok tidak berubah sampai barang masuk dicatat.
- **Alert stok rendah** — Saat stok melewati batas minimum, server membuat notifikasi khusus owner dan mengirim email; bila kontak WhatsApp pemasok tersedia, email menyertakan tautan restock ke pemasok.
- **Laporan bulanan otomatis** — Ringkasan penjualan bulan sebelumnya dikirim ke email owner aktif setiap tanggal 1 pukul `MONTHLY_REPORT_HOUR` WIB. Scheduler berjalan di dalam server, memeriksa susulan saat server menyala, dan mencegah kirim ganda.
- **Dasbor, notifikasi, dan log aktivitas** — Ringkasan omzet, produk terlaris, tren penjualan bulanan, status stok, notifikasi, dan jejak aktivitas pengguna.
- **Siap deploy di cPanel** — Frontend statis dilayani langsung oleh server Express tanpa proses build terpisah; ikon dan pustaka grafik disertakan secara lokal.

## Tech Stack

| Lapisan | Teknologi |
|---|---|
| Runtime & Backend | Node.js `>= 22`, Express `4`, `dotenv` |
| Database | MySQL/MariaDB (InnoDB, `utf8mb4`), `mysql2` |
| Autentikasi & Keamanan | `bcryptjs`, `cookie-parser`, sesi server-side, OTP email, rate limit |
| AI Agent | REST API OpenAI-compatible (Groq, OpenRouter, Google Gemini) dengan *function/tool calling* |
| Email | `nodemailer` (SMTP) untuk OTP, Purchase Order, alert stok, laporan bulanan |
| Frontend | HTML5, CSS3, JavaScript vanilla (tanpa framework/bundler), Chart.js, Lucide Icons, font Inter |
| Deployment | cPanel/LiteSpeed atau hosting Node.js apa pun dengan MySQL/MariaDB |

## System Prerequisites

- **Node.js 22 atau lebih baru** dan npm.
- **MySQL 8+ atau MariaDB** dengan dukungan InnoDB dan `utf8mb4` (Laragon/XAMPP untuk pengembangan lokal, atau database dari cPanel untuk produksi).
- **API key LLM** minimal satu penyedia berformat OpenAI-compatible (mis. Groq, OpenRouter, atau Google Gemini) agar AI Agent Chat aktif.
- **Akun SMTP** (email domain cPanel atau Gmail dengan App Password) untuk OTP pendaftaran/reset sandi, pengiriman PO lewat email, alert stok, dan laporan bulanan. Tanpa SMTP, fitur yang membutuhkan email akan menolak dengan pesan yang jelas.
- **Git** (opsional) untuk mengkloning repositori.
- **Browser modern** dengan JavaScript aktif. Aplikasi memuat font Inter dari Google Fonts sehingga membutuhkan akses internet untuk tampilan font optimal.

## Environment Variables

Salin `.env.example` menjadi `.env`, lalu isi nilainya. File `.env` **tidak boleh di-commit** dan sudah masuk `.gitignore`.

| Variabel | Wajib / Default | Keterangan |
|---|---|---|
| `PORT` | `3000` | Port server HTTP. |
| `NODE_ENV` | `development` | Isi `production` saat deploy. Memengaruhi default laporan bulanan dan `ALLOW_LLM_TEST`. |
| `APP_URL` | `http://localhost:<PORT>` | Alamat publik aplikasi untuk tautan di email; isi URL produksi saat deploy. |
| `DB_HOST` | `127.0.0.1` | Host database MySQL/MariaDB. |
| `DB_PORT` | `3306` | Port database. |
| `DB_USER` | `root` | Pengguna database. |
| `DB_PASSWORD` | kosong | Kata sandi database. |
| `DB_NAME` | `nadi` | Nama database. |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` | Base URL penyedia LLM utama (format OpenAI-compatible). |
| `LLM_API_KEY` | kosong | API key penyedia utama; wajib untuk mengaktifkan AI Agent. |
| `LLM_MODEL` | `openai/gpt-oss-120b` | Model penyedia utama. |
| `LLM_REASONING_EFFORT` | `low` | Tingkat reasoning untuk model yang mendukung (mis. gpt-oss). |
| `LLM_FALLBACK_BASE_URL` | `https://openrouter.ai/api/v1` | Base URL penyedia cadangan 1. |
| `LLM_FALLBACK_API_KEY` | kosong | API key penyedia cadangan 1; opsional. |
| `LLM_FALLBACK_MODEL` | `openrouter/free` | Model penyedia cadangan 1. |
| `LLM_FALLBACK_REASONING_EFFORT` | `low` | Tingkat reasoning penyedia cadangan 1. |
| `LLM_FALLBACK2_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta/openai` | Base URL penyedia cadangan 2. |
| `LLM_FALLBACK2_API_KEY` | kosong | API key penyedia cadangan 2; opsional. |
| `LLM_FALLBACK2_MODEL` | `gemini-3.5-flash-lite` | Model penyedia cadangan 2. |
| `LLM_FALLBACK2_REASONING_EFFORT` | kosong | Opsional; hanya dikirim bila diisi. |
| `AGENT_ENABLED` | `true` | Saklar darurat fitur AI Agent (`false` membuat chat AI menolak menjawab). |
| `AGENT_USER_DAILY` | `20` | Batas pertanyaan per akun per hari (tanggal WIB). |
| `AGENT_TOKO_DAILY` | `30` | Batas pertanyaan per toko per hari (tanggal WIB). |
| `AGENT_GLOBAL_CALLS_DAILY` | `70` | Batas panggilan LLM global per hari (batas 00.00 UTC = 07.00 WIB). |
| `AGENT_GLOBAL_TOKENS_DAILY` | `150000` | Batas token LLM global per hari (batas 00.00 UTC). |
| `AGENT_COOLDOWN_SECONDS` | `10` | Jeda minimal antarpertanyaan per akun. |
| `AGENT_TPM_TOKENS` | `5000` | Batas token per 60 detik untuk semua toko. |
| `MONTHLY_REPORT_ENABLED` | `true` di production; `false` di lokal | Mengaktifkan pengiriman laporan bulanan otomatis. |
| `MONTHLY_REPORT_HOUR` | `8` | Jam pengiriman laporan bulanan (0–23, WIB). |
| `SMTP_HOST` | kosong | Host SMTP, mis. `mail.domainanda.com` atau `smtp.gmail.com`. |
| `SMTP_PORT` | `465` | Port SMTP (465 untuk `SMTP_SECURE=true`, 587 untuk `false`). |
| `SMTP_SECURE` | `true` | Gunakan koneksi TLS/SSL. |
| `SMTP_USER` | kosong | Alamat email lengkap untuk autentikasi SMTP. |
| `SMTP_PASS` | kosong | Kata sandi email/App Password SMTP. |
| `MAIL_FROM` | `SMTP_USER` | Nama dan alamat pengirim, mis. `"NADI <emailanda@gmail.com>"`. |
| `ALLOW_LLM_TEST` | `true` di luar production; `false` di production | Mengizinkan `GET /api/health/llm` untuk uji koneksi LLM. Matikan di hosting publik setelah uji. |

Catatan penyedia LLM: setiap slot hanya aktif bila `*_BASE_URL`, `*_API_KEY`, dan `*_MODEL` terisi. Slot yang tidak lengkap diabaikan; fallback dicoba berurutan saat penyedia sebelumnya gagal (429, 5xx, timeout, atau gangguan jaringan).

## Getting Started

### Pengembangan lokal

1. Klon repositori dan masuk ke foldernya:

   ```bash
   git clone https://github.com/FahryMcTominay/NADI.git
   cd NADI
   ```

2. Pasang dependensi:

   ```bash
   npm install
   ```

3. Salin konfigurasi contoh, lalu isi kredensial database, minimal satu penyedia LLM, dan SMTP:

   ```bash
   # Windows
   copy .env.example .env
   # macOS/Linux
   cp .env.example .env
   ```

4. Buat database dan tabel:

   ```bash
   npm run db:setup
   ```

5. Isi data contoh **khusus lokal** (perintah ini menghapus seluruh data lalu mengisi ulang dengan data contoh Toko Tani Makmur):

   ```bash
   npm run db:seed
   ```

6. Jalankan aplikasi:

   ```bash
   npm start
   # atau dengan auto-reload saat pengembangan
   npm run dev
   ```

7. Buka `http://localhost:3000`.

### Pemeriksaan koneksi

```bash
npm run test:llm
npm run test:mail
npm run test:mail -- alamat@tujuan.com
```

Endpoint kesehatan tersedia di `GET /api/health` dan `GET /api/health/llm` (selama `ALLOW_LLM_TEST=true`).

### Catatan produksi

- Jangan pernah menjalankan `npm run db:seed` di produksi karena perintah itu menghapus data yang ada. Untuk database produksi, gunakan `npm run db:setup` bila perlu membuat tabel yang belum ada, atau impor SQL melalui phpMyAdmin.
- Set `NODE_ENV=production`, `APP_URL=https://domainanda.com`, serta kredensial database/LLM/SMTP produksi di `.env`.
- Tidak perlu cron terpisah: scheduler laporan bulanan berjalan di dalam proses server dan memeriksa setiap 15 menit.
- Semua perhitungan tanggal dan jam bisnis menggunakan zona waktu **WIB (`Asia/Jakarta`)**.

## Usage Example

Buka **https://agsiry.site** (atau `http://localhost:3000` untuk lokal), lalu masuk memakai akun demo di bagian [Demo Credentials](#demo-credentials).

Contoh alur penggunaan sebagai owner:

1. **Lihat dasbor** — periksa ringkasan stok, omzet, produk terlaris, dan tren penjualan bulanan.
2. **Catat transaksi** — buat invoice penjualan di menu kasir/penjualan; stok produk berkurang otomatis dalam satu transaksi database.
3. **Tanya AI Agent Chat** — buka halaman AI Agent Chat dan ajukan pertanyaan seperti:
   - *"Produk apa saja yang stoknya menipis dan berapa saran restock?"*
   - *"Apa produk terlaris minggu ini?"*
   - *"Buat laporan penjualan bulan ini."*
4. **Submit for Approval** — pada jawaban AI Agent Chat yang berisi rekomendasi pembelian, tekan tombol **Submit for Approval** untuk mengirimkannya sebagai draf persetujuan (`Pending`). AI tidak mengubah data apa pun secara langsung.
5. **Approve di halaman Persetujuan** — saat owner menekan tombol **Approve**, server otomatis membuat Purchase Order per pemasok. Stok belum berubah.
6. **Tindak lanjuti Purchase Order** — buka dokumen PO, cetak bila perlu, isi kontak pemasok, lalu kirim via tautan WhatsApp (`wa.me`, tetap dikirim manual dari perangkat owner) atau email melalui SMTP.
7. **Catat barang masuk** setelah barang tiba untuk menambah stok.

Uji cepat API dari terminal:

```bash
curl http://localhost:3000/api/health
curl http://localhost:3000/api/health/llm
```

## Demo Credentials

### Demo online untuk juri

| Lingkungan | Peran | Email | Kata sandi | Keterangan |
|---|---|---|---|---|
| https://agsiry.site | Owner | `demo@agsiry.site` | `Nadi_Demo_GDGoCIPB` | Toko demo terisolasi `DEMO-JURI` dengan data contoh ringkas; aman untuk mencoba alur AI Agent Chat, persetujuan, dan Purchase Order tanpa menyentuh data toko asli. |

### Akun data contoh lokal (`npm run db:seed`)

| Peran | Status | Email | Kata sandi |
|---|---|---|---|
| Owner | Active | `budi@tanimakmur.id` | `nadi1234` |
| Employee | Active | `sari@tanimakmur.id` | `nadi1234` |
| Employee | Pending | `agus@tanimakmur.id` | `nadi1234` |

> Akun lokal hanya dibuat oleh `npm run db:seed` untuk pengembangan. Jangan dijalankan atau dipakai di produksi. AI Agent Chat hanya dapat diakses oleh akun berperan **owner**.

## License & Acknowledgments

### License

© 2026 UI, U nya Unindra. All rights reserved.

Kode dan aset proyek ini dibuat untuk keperluan pengembangan dan kompetisi. Tidak ada lisensi open-source yang diberikan untuk mendistribusikan ulang atau memodifikasi proyek ini tanpa izin tertulis dari tim.

### Acknowledgments

- [Node.js](https://nodejs.org/), [Express](https://expressjs.com/), dan [MySQL/MariaDB](https://www.mysql.com/) sebagai fondasi backend dan basis data.
- [mysql2](https://github.com/sidorares/node-mysql2), [bcryptjs](https://github.com/dcodeIO/bcrypt.js), [cookie-parser](https://github.com/expressjs/cookie-parser), [dotenv](https://github.com/motdotla/dotenv), dan [Nodemailer](https://nodemailer.com/) untuk koneksi database, autentikasi, konfigurasi, dan pengiriman email.
- [Chart.js](https://www.chartjs.org/) (MIT), [Lucide Icons](https://lucide.dev/) (ISC), dan font [Inter](https://rsms.me/inter/) (SIL Open Font License) untuk tampilan antarmuka.
- Penyedia LLM [Groq](https://groq.com/), [OpenRouter](https://openrouter.ai/), dan [Google Gemini](https://ai.google.dev/) yang kompatibel dengan format OpenAI Chat Completions.
- Seluruh pengguna dan penguji yang telah membantu mencoba alur NADI.
