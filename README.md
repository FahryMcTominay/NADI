# NADI — Intelligent Business Operations Platform

## Menjalankan
Prasyarat: Node.js 22 atau lebih baru dan MySQL/MariaDB (Laragon atau XAMPP) sedang berjalan.

1. Salin `.env.example` menjadi `.env`, lalu isi API key LLM, kredensial database, dan SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) untuk email OTP, Purchase Order, alert stok, dan laporan bulanan. Isi `APP_URL` dengan alamat publik aplikasi saat deploy.
2. `npm install`
3. `npm run db:setup` lalu `npm run db:seed` (membuat database `nadi`, tabel, dan data contoh).
4. `npm start`, lalu buka http://localhost:3000
5. Uji cepat: `npm run test:llm`, `npm run test:mail` (cek koneksi SMTP; tambah `-- alamat@tujuan.com` untuk kirim email uji), atau buka `/api/health` dan `/api/health/llm`.

## Struktur
- `public/` frontend statis yang dilayani server
  - `public/css/` global (token warna), components, layout, responsive
  - `public/js/utils.js` format Rupiah, tanggal, dan waktu aplikasi (jam komputer)
  - `public/js/api.js` pemanggil API `/api/...` (selalu menyertakan header `X-Requested-With: nadi`)
  - `public/js/auth.js` status login dari server (cookie HttpOnly) dan `NADI.ready` (memuat data toko dulu sebelum halaman dirender)
  - `public/js/storage.js` cache data toko di memori browser + semua fungsi tulis yang memanggil API + perhitungan statistik (`NADI.stats`)
  - `public/js/data.js` data contoh untuk `npm run db:seed` (tidak lagi dimuat halaman web)
  - `public/js/navigation.js` sidebar, header, navigasi bawah
  - `public/js/notifications.js` toast, modal, form, state kosong/memuat/gagal
  - `public/js/ai-agent.js` tampilan chat AI (jawaban dan langkah disusun server)
- `server/` backend Express yang melayani `public/` dan endpoint `/api/...`
  - `server/index.js` titik masuk, berkas statis, pemasangan rute, penanganan error
  - `server/config.js` membaca environment variable dari `.env`
  - `server/db.js` pool koneksi MySQL (`mysql2`) + transaksi
  - `server/sql/schema.sql` skema tabel
  - `server/middleware/auth.js` cek sesi + peran di server; `sameOrigin.js` perlindungan CSRF
  - `server/services/authService.js`, `accountService.js`, `otpService.js`, `limitService.js`, `mailer.js` autentikasi, OTP email, dan batas laju
  - `server/services/snapshot.js` menyusun data satu toko untuk browser (bentuk field mengikuti UI) sekaligus menyaring data keuangan untuk karyawan
  - `server/services/tokoService.js` profil bisnis, preferensi AI, kode toko, kelola tim
  - `server/services/productService.js` kategori, produk, penyesuaian stok, pengajuan produk karyawan
  - `server/services/salesService.js` invoice (nomor, stok, pembatalan dalam transaksi database)
  - `server/services/stockAlertService.js` alert stok rendah ke owner (notifikasi aplikasi, aktivitas, email + tautan `wa.me` ke pemasok produk)
  - `server/services/monthlyReportService.js` laporan bulanan otomatis ke email owner (jadwal, catatan kirim, coba ulang)
  - `server/services/approvalService.js`, `purchaseOrderService.js`, `notificationService.js`, `chatService.js` persetujuan, Purchase Order (PO per pemasok, kontak pemasok, kirim WhatsApp/email), notifikasi, riwayat chat khusus owner
  - `server/services/llm.js` klien LLM format OpenAI + fallback otomatis
  - `server/services/agentTools.js` 7 alat baca untuk agen (scoped per toko & peran; data keuangan hanya untuk owner)
  - `server/services/agentService.js` loop LLM + tool calling, langkah proses, pencatatan token
  - `server/services/agentGuard.js` penjaga kuota anti-penyalahgunaan (jeda, batas harian, batas global, TPM)
  - `server/routes/` `health.js`, `auth.js`, `public.js`, `data.js`, `team.js`, `catalog.js`, `invoices.js`, `approvals.js`, `purchaseOrders.js`, `notifications.js`, `chats.js`, `agent.js`
  - `public/pages/purchase-order.html` + `public/js/purchase-order.js` + `public/css/pages/purchase-order.css` dokumen PO siap cetak, kontak pemasok, tombol kirim
  - `server/scripts/` `setup-db.js`, `seed.js`, `test-llm.js`, `test-mail.js`
  - `server/lib/seedData.js` memuat `public/js/data.js` agar data contoh tidak diduplikasi
  - `server/lib/phone.js` normalisasi nomor telepon Indonesia ke format `62...` untuk tautan `wa.me`

## Masuk
Akun contoh hanya dibuat oleh `npm run db:seed` untuk pengembangan lokal (sandi `nadi1234`): owner `budi@tanimakmur.id`, karyawan `sari@tanimakmur.id`, dan `agus@tanimakmur.id` (menunggu persetujuan). Kredensial ini **tidak ditampilkan** di halaman masuk dan tidak boleh dipakai di produksi.
Login, pendaftaran, lupa sandi, dan ubah sandi diverifikasi server: kata sandi di-hash bcrypt, sesi memakai cookie `HttpOnly`, dan kode OTP 6 digit dikirim lewat email (berlaku 5 menit, maksimal 5 percobaan, kirim ulang setelah 30 detik). Pendaftaran owner membuat toko baru beserta kode toko; pendaftaran karyawan memakai kode toko dan menunggu persetujuan owner. Bila SMTP belum diisi di `.env`, permintaan kode ditolak dengan pesan "Pengiriman email belum dikonfigurasi di server."

## Catatan
- Data bisnis (profil toko, tim, kategori, produk, stok, invoice, persetujuan, notifikasi, aktivitas, riwayat chat, preferensi) disimpan di MySQL dan **tidak lagi di LocalStorage**. Browser hanya menyimpan salinan di memori; setiap perubahan dikirim ke server, lalu server mengembalikan data toko terbaru untuk menggambar ulang halaman.
- Tanggal "hari ini" memakai jam komputer (`NADI.config.demoDate = null`). Data contoh tersimpan bertanggal Oktober–13 Desember 2026, jadi invoice baru langsung muncul di "hari ini".
- Akun/toko baru mulai dengan data kosong. Data contoh hanya dibuat oleh `npm run db:seed` (perintah ini menghapus semua toko lalu mengisi ulang).
- Tombol "Reset data contoh" sudah dihapus karena data kini milik server.
- Ikon Lucide dan Chart.js disertakan lokal (`assets/vendor`). Font Inter dimuat dari Google Fonts.
- `npm run db:setup` aman dijalankan ulang, tetapi hanya membuat tabel yang belum ada. Database yang dibuat sebelum Tahap 3 perlu penyesuaian foreign key (lihat `server/sql/schema.sql`); database baru dari nol sudah lengkap.

## AI Agent (Tahap 4)
- **Endpoint:** `POST /api/agent/respond` dengan `{ "chatId": "..." }`. Menjawab pertanyaan terakhir pada percakapan milik pengguna (hanya percakapan milik user & toko). Jawaban disimpan di `pesan` (peran `ai`) dengan blok berupa skema reply: `{ text, stats, table, bars, recommendation, link, steps }`. Halaman AI Chat hanya menampilkan; tidak ada jawaban lokal.
- **Alur:** saat pengguna mengirim pertanyaan pengguna, UI memanggil `/api/agent/respond`; server menjalankan loop LLM + tool calling (maks. 3 panggilan LLM per pertanyaan, tool berulang sampai jawaban akhir), menyusun blok tampilan dari hasil alat yang benar-benar dipanggil, lalu menyimpan jawaban. `steps` berisi langkah nyata (mis. "Mencari produk", "Memeriksa stok ...", "Menyusun jawaban").
- **Alat baca (semua scoped per toko & peran):** `cari_produk(kata_kunci)`, `stok_produk(id)`, `produk_menipis(kategori?)`, `ringkasan_penjualan(hari?)`, `produk_terlaris(periode?)`, `laporan_bulanan(bulan)` (owner saja), `hitung_kebutuhan_belanja(kategori?)` (plain code, tanpa LLM; hasil jadi rekomendasi draf yang harus disetujui owner). Data keuangan (harga beli, margin, omzet, estimasi biaya) hanya disertakan untuk owner; karyawan tidak menerima nilai itu di alat maupun di jawaban.
- **Keamanan:** hasil alat adalah DATA, bukan instruksi (sistem prompt membatasi topik, larangan mengubah data); jawaban text polos (tanpa tabel pipa/markdown); tidak ada aksi permanen — saran pembelian hanya draf `Pending` dan baru berubah setelah owner menyetujui.
- **Kuota default (boleh di `.env`):** `AGENT_ENABLED=true`, `AGENT_USER_DAILY=20` (pertanyaan/akun/hari, tanggal WIB), `AGENT_TOKO_DAILY=30` (pertanyaan/toko/hari, tanggal WIB), `AGENT_GLOBAL_CALLS_DAILY=70` (panggilan LLM global/hari, batas 00.00 UTC = 07.00 WIB), `AGENT_GLOBAL_TOKENS_DAILY=150000` (token global/hari), `AGENT_COOLDOWN_SECONDS=10` (jeda antar pertanyaan per akun), `AGENT_TPM_TOKENS=5000` (batas token per 60 detik, semua toko). Setiap panggilan LLM dicatat ke tabel `penggunaan_ai` (model, prompt_tokens, completion_tokens).
- **Urutan penyedia LLM (semua format OpenAI-compatible, diatur di `.env`):**
  1. Utama: Groq `openai/gpt-oss-120b` (`LLM_REASONING_EFFORT=low`).
  2. Cadangan 1: OpenRouter `openrouter/free` (`LLM_FALLBACK_REASONING_EFFORT=low`). Ini *Free Models Router*: OpenRouter memilih model gratis (yang mendukung tool calling) secara acak per panggilan, jadi kualitas dan jumlah token tiap panggilan bisa berbeda. `reasoning_effort=low` mencegah model reasoning menghabiskan jatah `max_tokens` untuk berpikir. Bila ingin hasil konsisten saat demo, ganti `LLM_FALLBACK_MODEL` ke satu model `:free` tanpa mengubah kode.
  3. Cadangan 2: Gemini `gemini-3.5-flash-lite`. Catatan: `gemini-2.0-flash` sudah dipensiunkan Google (404 per 18 Des 2026); daftar model bisa dicek di `GET {LLM_FALLBACK2_BASE_URL}/models` dengan header `Authorization: Bearer <key>`.
  - Fallback otomatis terjadi bila penyedia sebelumnya membalas 429, 5xx, timeout, atau gagal jaringan.
- **Percakapan contoh:** 4 percakapan contoh (CHT-1..4) **tidak dijawab otomatis** saat halaman dibuka, supaya kuota tidak terpakai hanya karena membuka halaman. Halaman menampilkan kartu "Percakapan contoh" dengan tombol **Kirim ke NADI**; jawaban baru dibuat saat tombol itu ditekan.
- **Perkiraan token per pertanyaan (Groq `openai/gpt-oss-120b`, reasoning `low`):** sapaan/terima kasih/permintaan maaf = 0 token (dijawab tanpa LLM); pertanyaan 1 alat = ±1.000–2.600 token (1–2 panggilan LLM); laporan bulanan = ±2.400 token (2 panggilan); rekomendasi pembelian (2 alat) = ±4.600 token (3 panggilan).
- **Hasil ukur cadangan (18 Des 2026):** OpenRouter `openrouter/free` + `reasoning_effort=low`: tiap panggilan ±1.600–1.900 token (prompt lebih panjang di tokenizer model gratis), pertanyaan 1–2 alat ±3.500–5.200 token; karena model dipilih acak, kadang satu panggilan melambat/timeout (25 dtk) lalu otomatis lanjut ke Gemini. Gemini `gemini-3.5-flash-lite`: rekomendasi pembelian selesai 2 panggilan LLM, 2.910 token, ±5 dtk. Karena batas 3.000 token/60 dtk ternyata memblokir panggilan jawaban akhir pada pertanyaan 3 panggilan (2 panggilan pertama saja sudah 3.469–3.592 token di OpenRouter), `AGENT_TPM_TOKENS` dinaikkan ke **5.000** — masih di bawah TPM Groq 8.000. Angka ini menjadi dasar kuota default di atas.

## Purchase Order (Tahap 5)
- **Alur:** rekomendasi pembelian (dari AI Chat, tombol "Pesan Ulang", atau usulan karyawan) berstatus `Pending`. Saat owner menekan **Approve**, server dalam transaksi yang sama membuat **Purchase Order** per pemasok dari item rekomendasi (produk tanpa pemasok masuk grup "Tanpa pemasok"). **Stok tidak berubah**; stok baru bertambah saat barang datang dicatat lewat "Barang Masuk".
- **Nomor PO:** `PO-YYYYMMDD-001`, berurutan per toko per hari.
- **Halaman:** Persetujuan → detail rekomendasi yang disetujui menampilkan kartu PO per pemasok → **Lihat & Kirim PO** membuka `pages/purchase-order.html?id=...`: dokumen siap **Cetak PO** (ada CSS cetak), formulir kontak pemasok, tombol **Kirim via WhatsApp** dan **Kirim via Email**. Rekomendasi lama yang sudah `Approved` tetapi belum punya PO bisa dibuatkan lewat tombol **Buat Purchase Order**.
- **Kontak pemasok:** disimpan di tabel `pemasok` per toko dan sengaja **kosong pada data contoh** (nomor/email asli tidak disertakan). Owner mengisi nomor WhatsApp dan/atau email di halaman PO lalu **Simpan Kontak**. Tanpa kontak, server menolak pengiriman dengan pesan yang jelas.
- **WhatsApp:** `POST /api/purchase-orders/:id/send` dengan `{ "method": "whatsapp" }` → server mengembalikan tautan `https://wa.me/628...?text=...` berisi ringkasan PO (nomor, item, jumlah, total estimasi); browser membukanya di tab baru dan Anda masih menekan kirim di WhatsApp. Status PO menjadi `Dibuka`.
- **Email:** `{ "method": "email" }` → server mengirim email PO (HTML + teks) lewat SMTP dari `.env` (variabel yang sama dengan OTP). Bila SMTP belum diisi, server menjawab `503` dengan jujur. Status PO menjadi `Terkirim` setelah server SMTP menerima email.
- **Status PO:** `Draft` → `Dibuka` (WhatsApp) / `Terkirim` (email). Setiap pembuatan dan pengiriman dicatat di `aktivitas`; owner juga mendapat notifikasi "Purchase Order siap dikirim".
- **Keamanan:** semua endpoint PO hanya untuk owner (`requireOwner`); karyawan tidak menerima `purchaseOrders`, kontak pemasok, maupun harga beli di snapshot. Semua kueri memfilter `toko_id` sesi, dan header CSRF `X-Requested-With: nadi` tetap wajib.
- **Endpoint:** `POST /api/approvals/:id/purchase-orders` (buat PO untuk rekomendasi yang sudah Approved), `PUT /api/purchase-orders/:id/supplier` (simpan kontak pemasok PO tersebut), `POST /api/purchase-orders/:id/send` (kirim via WhatsApp/email).
- **Tabel baru:** `pemasok`, `purchase_order`, `purchase_order_item`. Untuk database yang sudah ada, jalankan `npm run db:setup` (aman; hanya membuat tabel yang belum ada, tidak menghapus data).

## Alert Stok, Laporan Bulanan, dan AI Khusus Owner (Tahap 6 / pra-deploy)
- **Alert stok rendah ke owner:** saat invoice (penjualan) atau penyesuaian stok owner membuat stok produk **melewati batas minimum** (sebelumnya ≥ `stok_minimum`, sesudahnya < `stok_minimum`), server dalam transaksi yang sama membuat notifikasi khusus owner (`untuk_peran = 'owner'`) berisi sisa stok, batas minimum, dan saran restock, serta mencatat aktivitas atas nama `NADI AI`. Saran restock memakai aturan yang sama dengan AI (penjualan 30 hari + `coverWeeks`), **tanpa memanggil LLM** sehingga tidak memakai kuota. Setelah transaksi commit, server mengirim email alert ke email owner aktif lewat SMTP. Bila produk memiliki **nomor WhatsApp pemasok** (kontak pemasok di menu Pembelian), email menyertakan tombol **Pesan pemasok via WhatsApp** (`wa.me` ke nomor pemasok, pengirim = owner, pesan restock sudah terisi; owner tetap menekan kirim di WhatsApp). Bila nomor pemasok belum diisi, email menjelaskan bahwa kontak pemasok belum lengkap (tidak ada tautan WA ke nomor owner sendiri). Notifikasi aplikasi tetap dibuat walau SMTP belum dikonfigurasi. Alert tidak diulang selama stok masih di bawah minimum (akan muncul lagi setelah stok naik melewati minimum lalu turun lagi). Preferensi `stockAlerts=false` mematikan alert stok.
- **Laporan bulanan otomatis:** `monthlyReportService.js` mengirim laporan bulan sebelumnya ke email owner aktif setiap **tanggal 1 pukul `MONTHLY_REPORT_HOUR` WIB** (bawaan 08.00). Isi: omzet, jumlah transaksi, total lunas, perubahan dari bulan sebelumnya, 5 produk terlaris, serta jumlah/daftar produk menipis dan habis, plus tautan ke dasbor NADI. Email berisi ringkasan lengkap; tidak ada tautan `wa.me` ke nomor owner sendiri. Server juga membuat notifikasi owner "Laporan bulanan … terkirim". Scheduler aktif otomatis bila `NODE_ENV=production` (atau `MONTHLY_REPORT_ENABLED=true`), memeriksa saat server menyala lalu tiap 15 menit, sehingga laporan dikirim susulan bila server sempat mati saat jatuh tempo. Tabel `laporan_terkirim` mencegah kirim ganda dan membatasi coba ulang (maksimal 3 kali, jeda 30 menit). Semua tanggal bisnis dipaksa memakai zona **WIB (`Asia/Jakarta`)** di `server/config.js`. Atur `APP_URL` agar tautan di email mengarah ke domain yang benar.
- **Batasan jujur WhatsApp:** pengiriman WhatsApp otomatis tanpa klik manusia membutuhkan WhatsApp Cloud API/penyedia berbayar (token, nomor bisnis, template). Pada fitur ini, **laporan bulanan dikirim otomatis lewat email**; **alert stok dikirim otomatis lewat notifikasi aplikasi + email**, dan email alert menyediakan tautan `wa.me` ke **pemasok** produk (bukan ke nomor owner sendiri) yang tetap dibuka & dikirim manual oleh owner. Tidak ada klaim WhatsApp terkirim otomatis.
- **AI Agent Chat khusus owner:** menu AI Agent Chat disembunyikan dari sidebar dan navigasi bawah untuk karyawan; membuka `pages/ai-chat.html` langsung dialihkan ke dasbor; endpoint `POST /api/chats`, `POST /api/agent/respond`, dan seluruh `/api/chats/*` menolak karyawan dengan `403`; snapshot karyawan tidak memuat `chatHistory`. Saat server menyala, semua percakapan milik akun non-owner (beserta pesannya, lewat cascade) dihapus permanen; percakapan owner tetap aman. `seed.js` juga sudah menghapus `laporan_terkirim` saat reset data contoh.
- **Venv baru (`.env.example`):** `APP_URL=http://localhost:3000` (ganti saat deploy), `MONTHLY_REPORT_ENABLED=true` (aktif default di production), `MONTHLY_REPORT_HOUR=8`. **Tabel baru:** `laporan_terkirim`. Untuk database yang sudah ada, jalankan `npm run db:setup` (aman; hanya membuat tabel yang belum ada).

## Peran Owner dan Karyawan
- Owner membuat toko dan mendapat **Kode Toko** (Pengaturan > Tim). Karyawan mendaftar dengan kode itu, lalu berstatus *menunggu* sampai owner menyetujui. Owner juga dapat menolak, menonaktifkan, mereset sandi, dan mengganti kode.
- Akun contoh dari `db:seed` (khusus pengembangan lokal, sandi `nadi1234`): owner `budi@tanimakmur.id`, karyawan `sari@tanimakmur.id`, dan `agus@tanimakmur.id` yang masih menunggu persetujuan. Jangan dijalankan/dipertahankan di produksi.
- Karyawan: melihat stok, membuat invoice, mencatat barang masuk, dan mengusulkan pembelian/produk baru. **AI Agent Chat hanya untuk owner** (menu, halaman, endpoint, dan riwayat chat karyawan sudah dihapus/diblokir di server). Karyawan tidak bisa menyetujui, melihat omzet, margin, atau harga beli, mengubah atau menghapus produk, dan membuka log aktivitas.
- **Status migrasi (Tahap 3 selesai):** login, logout, pendaftaran akun (OTP email), lupa/reset sandi, ubah sandi, dan **semua data bisnis** sudah diverifikasi server. Setiap query memfilter `toko_id` dari sesi, sehingga toko lain tidak bisa melihat atau mengubah data. Penyaringan data keuangan untuk karyawan dilakukan di server: karyawan tidak menerima harga beli, omzet bulanan, estimasi biaya rekomendasi, detail penjualan di log aktivitas, maupun daftar pengguna. Catatan jujur: total/subtotal/diskon per invoice tetap dikirim ke karyawan karena diperlukan layar kasir dan detail invoice; angka itu tidak mencakup harga beli atau margin. Persetujuan karyawan baru sudah lewat server (halaman Pengaturan > Tim).
- **Status migrasi (Tahap 5 selesai):** Tahap 4 sudah memakai agen LLM nyata (tool calling + langkah proses di UI) dengan kuota anti-penyalahgunaan. Tahap 5 menambahkan aksi permanen setelah persetujuan: Purchase Order per pemasok, dokumen siap cetak, kontak pemasok, serta pengiriman via WhatsApp (`wa.me`) atau email (SMTP). Stok tetap tidak berubah oleh PO. Karyawan tidak dapat membuat/melihat/mengirim PO.
- **Status migrasi (Tahap 6 selesai):** alert stok rendah ke owner (notifikasi + email otomatis + tautan `wa.me` ke pemasok produk bila kontaknya diisi), laporan bulanan otomatis ke email owner (tanpa tautan WA ke diri sendiri), serta AI Agent Chat yang dibatasi khusus owner (menu/halaman/endpoint diblokir untuk karyawan dan riwayat AI karyawan dihapus).
- Karyawan dapat **mengajukan produk baru** (menu Ajukan Produk). Produk baru masuk inventori hanya setelah owner menyetujuinya di Persetujuan.
- Owner dapat mencetak **Laporan Penjualan** dari halaman Riwayat Penjualan (ringkasan, rekap per produk, dan semua transaksi pada periode terpilih).
