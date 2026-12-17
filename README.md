# NADI — Intelligent Business Operations Platform

## Menjalankan
Prasyarat: Node.js 22 atau lebih baru dan MySQL/MariaDB (Laragon atau XAMPP) sedang berjalan.

1. Salin `.env.example` menjadi `.env`, lalu isi API key LLM, kredensial database, dan SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) untuk email OTP pendaftaran/lupa sandi.
2. `npm install`
3. `npm run db:setup` lalu `npm run db:seed` (membuat database `nadi`, tabel, dan data contoh).
4. `npm start`, lalu buka http://localhost:3000
5. Uji cepat: `npm run test:llm`, atau buka `/api/health` dan `/api/health/llm`.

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
  - `public/js/ai-service.js` AI simulasi berbasis kata kunci (diganti agen LLM nyata di Tahap 4), `public/js/ai-agent.js` tampilan chat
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
  - `server/services/salesService.js` invoice (nomor, stok, notifikasi stok menipis, pembatalan dalam transaksi database)
  - `server/services/approvalService.js`, `notificationService.js`, `chatService.js` persetujuan, notifikasi, riwayat chat
  - `server/services/llm.js` klien LLM format OpenAI + fallback otomatis
  - `server/routes/` `health.js`, `auth.js`, `public.js`, `data.js`, `team.js`, `catalog.js`, `invoices.js`, `approvals.js`, `notifications.js`, `chats.js`
  - `server/scripts/` `setup-db.js`, `seed.js`, `test-llm.js`
  - `server/lib/seedData.js` memuat `public/js/data.js` agar data contoh tidak diduplikasi

## Masuk
Akun contoh (sandi `nadi1234`): owner `budi@tanimakmur.id`, karyawan `sari@tanimakmur.id`, dan `agus@tanimakmur.id` (menunggu persetujuan).
Login, pendaftaran, lupa sandi, dan ubah sandi diverifikasi server: kata sandi di-hash bcrypt, sesi memakai cookie `HttpOnly`, dan kode OTP 6 digit dikirim lewat email (berlaku 5 menit, maksimal 5 percobaan, kirim ulang setelah 30 detik). Pendaftaran owner membuat toko baru beserta kode toko; pendaftaran karyawan memakai kode toko dan menunggu persetujuan owner. Bila SMTP belum diisi di `.env`, permintaan kode ditolak dengan pesan "Pengiriman email belum dikonfigurasi di server."

## Catatan
- Data bisnis (profil toko, tim, kategori, produk, stok, invoice, persetujuan, notifikasi, aktivitas, riwayat chat, preferensi) disimpan di MySQL dan **tidak lagi di LocalStorage**. Browser hanya menyimpan salinan di memori; setiap perubahan dikirim ke server, lalu server mengembalikan data toko terbaru untuk menggambar ulang halaman.
- Tanggal "hari ini" memakai jam komputer (`NADI.config.demoDate = null`). Data contoh tersimpan bertanggal Oktober–13 Desember 2026, jadi invoice baru langsung muncul di "hari ini".
- Akun/toko baru mulai dengan data kosong. Data contoh hanya dibuat oleh `npm run db:seed` (perintah ini menghapus semua toko lalu mengisi ulang).
- Tombol "Reset data contoh" sudah dihapus karena data kini milik server.
- Ikon Lucide dan Chart.js disertakan lokal (`assets/vendor`). Font Inter dimuat dari Google Fonts.
- `npm run db:setup` aman dijalankan ulang, tetapi hanya membuat tabel yang belum ada. Database yang dibuat sebelum Tahap 3 perlu penyesuaian foreign key (lihat `server/sql/schema.sql`); database baru dari nol sudah lengkap.

## Peran Owner dan Karyawan
- Owner membuat toko dan mendapat **Kode Toko** (Pengaturan > Tim). Karyawan mendaftar dengan kode itu, lalu berstatus *menunggu* sampai owner menyetujui. Owner juga dapat menolak, menonaktifkan, mereset sandi, dan mengganti kode.
- Akun contoh (sandi `nadi1234`): owner `budi@tanimakmur.id`, karyawan `sari@tanimakmur.id`, dan `agus@tanimakmur.id` yang masih menunggu persetujuan.
- Karyawan: bisa memakai AI Chat (tanpa data keuangan), melihat stok, membuat invoice, mencatat barang masuk, dan mengusulkan pembelian. Karyawan tidak bisa menyetujui, melihat omzet, margin, atau harga beli, mengubah atau menghapus produk, dan membuka log aktivitas.
- **Status migrasi (Tahap 3 selesai):** login, logout, pendaftaran akun (OTP email), lupa/reset sandi, ubah sandi, dan **semua data bisnis** sudah diverifikasi server. Setiap query memfilter `toko_id` dari sesi, sehingga toko lain tidak bisa melihat atau mengubah data. Penyaringan data keuangan untuk karyawan dilakukan di server: karyawan tidak menerima harga beli, omzet bulanan, estimasi biaya rekomendasi, detail penjualan di log aktivitas, maupun daftar pengguna. Catatan jujur: total/subtotal/diskon per invoice tetap dikirim ke karyawan karena diperlukan layar kasir dan detail invoice; angka itu tidak mencakup harga beli atau margin. Persetujuan karyawan baru sudah lewat server (halaman Pengaturan > Tim).
- **Belum dimigrasi ke LLM (Tahap 4–5):** AI Chat masih memakai `ai-service.js` berbasis kata kunci; riwayat percakapannya sudah disimpan di server. Perintah AI belum memanggil LLM dan belum ada aksi pesanan pembelian nyata setelah persetujuan.
- Karyawan dapat **mengajukan produk baru** (menu Ajukan Produk). Produk baru masuk inventori hanya setelah owner menyetujuinya di Persetujuan.
- Owner dapat mencetak **Laporan Penjualan** dari halaman Riwayat Penjualan (ringkasan, rekap per produk, dan semua transaksi pada periode terpilih).
