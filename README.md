# NADI — Intelligent Business Operations Platform

## Menjalankan
Prasyarat: Node.js 22 atau lebih baru.

1. Salin `.env.example` menjadi `.env`, lalu isi API key LLM (petunjuk ada di komentar file).
2. `npm install`
3. `npm start`, lalu buka http://localhost:3000
4. Uji cepat: `npm run test:llm`, atau buka `/api/health` dan `/api/health/llm`.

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
  - `server/routes/health.js` `/api/health` dan `/api/health/llm`
  - `server/services/llm.js` klien LLM format OpenAI + fallback otomatis
  - `server/scripts/test-llm.js` uji sambungan keluar ke LLM

## Masuk
Akun contoh: `budi@tanimakmur.id` / `nadi1234`. Autentikasi dan OTP hanya simulasi di browser.

## Catatan
- Tanggal "hari ini" dikunci ke 13 Des 2026 agar sama dengan mockup (`NADI.config.demoDate` di `js/utils.js`; isi `null` untuk tanggal asli).
- Ikon Lucide dan Chart.js disertakan lokal (`assets/vendor`). Font Inter dimuat dari Google Fonts.
- Data tersimpan per browser. Gunakan "Reset data contoh" di menu avatar (ponsel: Menu) untuk mengulang.

## Peran Owner dan Karyawan
- Owner membuat toko dan mendapat **Kode Toko** (Pengaturan > Tim). Karyawan mendaftar dengan kode itu, lalu berstatus *menunggu* sampai owner menyetujui. Owner juga dapat menolak, menonaktifkan, mereset sandi, dan mengganti kode.
- Akun contoh (sandi `nadi1234`): owner `budi@tanimakmur.id`, karyawan `sari@tanimakmur.id`, dan `agus@tanimakmur.id` yang masih menunggu persetujuan.
- Karyawan: bisa memakai AI Chat (tanpa data keuangan), melihat stok, membuat invoice, mencatat barang masuk, dan mengusulkan pembelian. Karyawan tidak bisa menyetujui, melihat omzet, margin, atau harga beli, mengubah atau menghapus produk, dan membuka log aktivitas.
- **Batasan prototipe:** pembatasan peran hanya di sisi browser (ditambah pengaman di lapisan data) dan bukan keamanan sungguhan. Versi nyata wajib memeriksa peran di server. Prototipe hanya mendukung satu toko, sehingga pendaftaran owner baru menggantikan profil toko.
- Karyawan dapat **mengajukan produk baru** (menu Ajukan Produk). Produk baru masuk inventori hanya setelah owner menyetujuinya di Persetujuan.
- Owner dapat mencetak **Laporan Penjualan** dari halaman Riwayat Penjualan (ringkasan, rekap per produk, dan semua transaksi pada periode terpilih).
