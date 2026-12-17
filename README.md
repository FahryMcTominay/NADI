# NADI — Intelligent Business Operations Platform

## Menjalankan
Prasyarat: Node.js 22 atau lebih baru dan MySQL/MariaDB (Laragon atau XAMPP) sedang berjalan.

1. Salin `.env.example` menjadi `.env`, lalu isi API key LLM dan (bila perlu) kredensial database.
2. `npm install`
3. `npm run db:setup` lalu `npm run db:seed` (membuat database `nadi`, tabel, dan data contoh).
4. `npm start`, lalu buka http://localhost:3000
5. Uji cepat: `npm run test:llm`, atau buka `/api/health` dan `/api/health/llm`.

## Struktur
- `public/` frontend statis yang dilayani server
  - `public/css/` global (token warna), components, layout, responsive
  - `public/js/utils.js` format Rupiah & tanggal
  - `public/js/data.js` data contoh
  - `public/js/storage.js` satu-satunya akses LocalStorage + perhitungan statistik
  - `public/js/navigation.js` sidebar, header, navigasi bawah
  - `public/js/notifications.js` toast, modal, state kosong/memuat/gagal
  - `public/js/ai-service.js` AI simulasi (diganti agen nyata di Tahap 4), `public/js/ai-agent.js` tampilan chat
- `server/` backend Express yang melayani `public/` dan endpoint `/api/...`
  - `server/index.js` titik masuk, berkas statis, penanganan error
  - `server/config.js` membaca environment variable dari `.env`
  - `server/db.js` pool koneksi MySQL (`mysql2`) + transaksi
  - `server/sql/schema.sql` skema tabel
  - `server/middleware/auth.js` cek sesi + peran di server; `sameOrigin.js` perlindungan CSRF
  - `server/services/authService.js` login bcrypt, sesi, kunci sementara login gagal
  - `server/services/llm.js` klien LLM format OpenAI + fallback otomatis
  - `server/routes/health.js` `/api/health` (termasuk cek database) dan `/api/health/llm`
  - `server/routes/auth.js` `/api/auth/me`, `/login`, `/logout`, `/change-password`
  - `server/scripts/` `setup-db.js`, `seed.js`, `test-llm.js`
  - `server/lib/seedData.js` memuat `public/js/data.js` agar data contoh tidak diduplikasi

## Masuk
Akun contoh (sandi `nadi1234`): owner `budi@tanimakmur.id`, karyawan `sari@tanimakmur.id`, dan `agus@tanimakmur.id` (menunggu persetujuan).
Login diverifikasi server: kata sandi di-hash bcrypt, sesi memakai cookie `HttpOnly`. Halaman pendaftaran/OTP/lupa sandi lewat email sedang disiapkan (Tahap 2b).

## Catatan
- Tanggal "hari ini" dikunci ke 13 Des 2026 agar sama dengan mockup (`NADI.config.demoDate` di `js/utils.js`; isi `null` untuk tanggal asli).
- Ikon Lucide dan Chart.js disertakan lokal (`assets/vendor`). Font Inter dimuat dari Google Fonts.
- Setelah login, data toko masih dimuat dari LocalStorage browser sampai migrasi data ke server (Tahap 3). Gunakan "Reset data contoh" di menu avatar (ponsel: Menu) untuk mengulang.

## Peran Owner dan Karyawan
- Owner membuat toko dan mendapat **Kode Toko** (Pengaturan > Tim). Karyawan mendaftar dengan kode itu, lalu berstatus *menunggu* sampai owner menyetujui. Owner juga dapat menolak, menonaktifkan, mereset sandi, dan mengganti kode.
- Akun contoh (sandi `nadi1234`): owner `budi@tanimakmur.id`, karyawan `sari@tanimakmur.id`, dan `agus@tanimakmur.id` yang masih menunggu persetujuan.
- Karyawan: bisa memakai AI Chat (tanpa data keuangan), melihat stok, membuat invoice, mencatat barang masuk, dan mengusulkan pembelian. Karyawan tidak bisa menyetujui, melihat omzet, margin, atau harga beli, mengubah atau menghapus produk, dan membuka log aktivitas.
- **Status migrasi:** login, logout, ubah sandi, dan cek peran halaman sudah diverifikasi server. Data bisnis (produk, invoice, dll.) masih di LocalStorage browser dan baru dipindah ke server pada Tahap 3; sampai saat itu pembatasan data keuangan untuk karyawan belum ditegakkan server. Pendaftaran akun baru lewat server menyusul di Tahap 2b.
- Karyawan dapat **mengajukan produk baru** (menu Ajukan Produk). Produk baru masuk inventori hanya setelah owner menyetujuinya di Persetujuan.
- Owner dapat mencetak **Laporan Penjualan** dari halaman Riwayat Penjualan (ringkasan, rekap per produk, dan semua transaksi pada periode terpilih).
