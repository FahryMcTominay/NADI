-- Skema database NADI (MySQL/MariaDB, InnoDB, utf8mb4).
-- Semua tabel bisnis memiliki toko_id; setiap kueri wajib memfilternya dari sesi login.
-- ID memakai VARCHAR agar sama dengan ID yang sudah dipakai frontend (mis. PRD-BRS-001, INV-2026-1213-008).

CREATE TABLE IF NOT EXISTS toko (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  kode_toko VARCHAR(20) NOT NULL,
  nama VARCHAR(120) NOT NULL,
  pemilik VARCHAR(120) NOT NULL,
  telepon VARCHAR(40) NULL,
  alamat VARCHAR(255) NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_toko_kode (kode_toko)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pengguna (
  id VARCHAR(32) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  nama VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  peran ENUM('owner','employee') NOT NULL DEFAULT 'employee',
  status ENUM('active','pending','inactive') NOT NULL DEFAULT 'pending',
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_pengguna_email (email),
  KEY idx_pengguna_toko (toko_id),
  CONSTRAINT fk_pengguna_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kategori (
  id VARCHAR(32) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  nama VARCHAR(80) NOT NULL,
  ikon VARCHAR(40) NOT NULL DEFAULT 'tag',
  PRIMARY KEY (id),
  UNIQUE KEY uq_kategori_nama (toko_id, nama),
  CONSTRAINT fk_kategori_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS produk (
  id VARCHAR(40) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  kategori_id VARCHAR(32) NULL,
  nama VARCHAR(160) NOT NULL,
  sku VARCHAR(40) NOT NULL,
  satuan VARCHAR(20) NOT NULL,
  harga_beli INT UNSIGNED NOT NULL DEFAULT 0,
  harga_jual INT UNSIGNED NOT NULL DEFAULT 0,
  stok INT NOT NULL DEFAULT 0,
  stok_minimum INT NOT NULL DEFAULT 0,
  pemasok VARCHAR(120) NULL,
  gambar MEDIUMTEXT NULL,
  deskripsi TEXT NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_produk_sku (toko_id, sku),
  KEY idx_produk_kategori (kategori_id),
  CONSTRAINT fk_produk_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE,
  CONSTRAINT fk_produk_kategori FOREIGN KEY (kategori_id) REFERENCES kategori (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoice (
  id VARCHAR(40) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  nomor VARCHAR(40) NOT NULL,
  tanggal DATETIME NOT NULL,
  pelanggan VARCHAR(120) NOT NULL DEFAULT 'Pelanggan Umum',
  subtotal BIGINT NOT NULL DEFAULT 0,
  diskon BIGINT NOT NULL DEFAULT 0,
  total BIGINT NOT NULL DEFAULT 0,
  metode_bayar VARCHAR(30) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Lunas',
  kasir VARCHAR(120) NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invoice_nomor (toko_id, nomor),
  KEY idx_invoice_tanggal (toko_id, tanggal),
  CONSTRAINT fk_invoice_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- invoice_item dan tabel riwayat lain menyimpan produk_id TANPA foreign key:
-- riwayat harus tetap ada walau produknya dihapus (nama produk disalin di baris ini).
CREATE TABLE IF NOT EXISTS invoice_item (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  toko_id INT UNSIGNED NOT NULL,
  invoice_id VARCHAR(40) NOT NULL,
  produk_id VARCHAR(40) NULL,
  nama VARCHAR(160) NOT NULL,
  satuan VARCHAR(20) NOT NULL,
  qty INT NOT NULL,
  harga INT NOT NULL,
  PRIMARY KEY (id),
  KEY idx_item_invoice (invoice_id),
  KEY idx_item_produk (toko_id, produk_id),
  CONSTRAINT fk_item_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE,
  CONSTRAINT fk_item_invoice FOREIGN KEY (invoice_id) REFERENCES invoice (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pergerakan_stok (
  id VARCHAR(64) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  produk_id VARCHAR(40) NULL,
  nama_produk VARCHAR(160) NULL,
  tanggal DATETIME NOT NULL,
  jenis VARCHAR(30) NOT NULL,
  qty INT NOT NULL,
  stok_sebelum INT NOT NULL,
  stok_sesudah INT NOT NULL,
  referensi VARCHAR(120) NULL,
  PRIMARY KEY (id),
  KEY idx_mov_tanggal (toko_id, tanggal),
  KEY idx_mov_produk (toko_id, produk_id),
  CONSTRAINT fk_mov_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS approval (
  id VARCHAR(40) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  jenis ENUM('purchase','product') NOT NULL DEFAULT 'purchase',
  judul VARCHAR(200) NOT NULL,
  status ENUM('Pending','Approved','Rejected') NOT NULL DEFAULT 'Pending',
  dibuat_pada DATETIME NOT NULL,
  diusulkan_oleh VARCHAR(120) NULL,
  diputuskan_oleh VARCHAR(120) NULL,
  diputuskan_pada DATETIME NULL,
  alasan_tolak VARCHAR(255) NULL,
  penjelasan TEXT NULL,
  produk_baru JSON NULL,
  PRIMARY KEY (id),
  KEY idx_approval_status (toko_id, status, dibuat_pada),
  CONSTRAINT fk_approval_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS approval_item (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  toko_id INT UNSIGNED NOT NULL,
  approval_id VARCHAR(40) NOT NULL,
  produk_id VARCHAR(40) NULL,
  nama VARCHAR(160) NOT NULL,
  satuan VARCHAR(20) NOT NULL,
  stok_saat_ini INT NOT NULL DEFAULT 0,
  qty_saran INT NOT NULL DEFAULT 0,
  harga_beli INT UNSIGNED NULL,
  alasan VARCHAR(500) NULL,
  PRIMARY KEY (id),
  KEY idx_approval_item (approval_id),
  CONSTRAINT fk_approval_item_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE,
  CONSTRAINT fk_approval_item FOREIGN KEY (approval_id) REFERENCES approval (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Kontak pemasok per toko. Dibuat otomatis saat Purchase Order pertama untuk pemasok itu.
-- Kontak sengaja kosong pada data contoh: owner mengisinya sendiri sebelum mengirim PO.
CREATE TABLE IF NOT EXISTS pemasok (
  id VARCHAR(40) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  nama VARCHAR(120) NOT NULL,
  telepon VARCHAR(40) NULL,
  email VARCHAR(160) NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_pemasok_nama (toko_id, nama),
  CONSTRAINT fk_pemasok_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Purchase Order dibuat HANYA setelah owner menyetujui rekomendasi pembelian.
-- Satu approval bisa menjadi beberapa PO (dikelompokkan per pemasok).
CREATE TABLE IF NOT EXISTS purchase_order (
  id VARCHAR(40) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  approval_id VARCHAR(40) NOT NULL,
  pemasok_id VARCHAR(40) NULL,
  nomor VARCHAR(40) NOT NULL,
  status ENUM('Draft','Dibuka','Terkirim') NOT NULL DEFAULT 'Draft',
  metode ENUM('whatsapp','email') NULL,
  tujuan VARCHAR(160) NULL,
  dikirim_pada DATETIME NULL,
  dibuat_pada DATETIME NOT NULL,
  dibuat_oleh VARCHAR(120) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_po_nomor (toko_id, nomor),
  KEY idx_po_approval (approval_id),
  CONSTRAINT fk_po_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE,
  CONSTRAINT fk_po_approval FOREIGN KEY (approval_id) REFERENCES approval (id) ON DELETE CASCADE,
  CONSTRAINT fk_po_pemasok FOREIGN KEY (pemasok_id) REFERENCES pemasok (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS purchase_order_item (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  toko_id INT UNSIGNED NOT NULL,
  purchase_order_id VARCHAR(40) NOT NULL,
  produk_id VARCHAR(40) NULL,
  nama VARCHAR(160) NOT NULL,
  satuan VARCHAR(20) NOT NULL,
  qty INT NOT NULL,
  harga_beli INT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_po_item (purchase_order_id),
  CONSTRAINT fk_po_item_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE,
  CONSTRAINT fk_po_item_po FOREIGN KEY (purchase_order_id) REFERENCES purchase_order (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifikasi (
  id VARCHAR(40) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  judul VARCHAR(200) NOT NULL,
  isi VARCHAR(300) NULL,
  tanggal DATETIME NOT NULL,
  dibaca TINYINT(1) NOT NULL DEFAULT 0,
  untuk_peran ENUM('owner','employee') NULL,
  PRIMARY KEY (id),
  KEY idx_notif_tanggal (toko_id, tanggal),
  CONSTRAINT fk_notif_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- oleh: nama pengguna, atau "NADI AI" untuk aksi agen.
CREATE TABLE IF NOT EXISTS aktivitas (
  id VARCHAR(40) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  oleh VARCHAR(120) NULL,
  jenis VARCHAR(30) NOT NULL,
  judul VARCHAR(200) NOT NULL,
  detail VARCHAR(255) NULL,
  tanggal DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_aktivitas_tanggal (toko_id, tanggal),
  CONSTRAINT fk_aktivitas_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS percakapan (
  id VARCHAR(40) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  pengguna_id VARCHAR(32) NOT NULL,
  judul VARCHAR(200) NOT NULL,
  dibuat_pada DATETIME NOT NULL,
  diperbarui_pada DATETIME NOT NULL,
  seed_contoh TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_percakapan_pengguna (toko_id, pengguna_id, diperbarui_pada),
  CONSTRAINT fk_percakapan_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- blok: balasan terstruktur AI (stats, table, bars, recommendation, link, steps) dalam JSON.
CREATE TABLE IF NOT EXISTS pesan (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  toko_id INT UNSIGNED NOT NULL,
  percakapan_id VARCHAR(40) NOT NULL,
  urutan INT NOT NULL,
  peran ENUM('user','ai') NOT NULL,
  teks TEXT NULL,
  tanggal DATETIME NOT NULL,
  blok JSON NULL,
  lampiran VARCHAR(255) NULL,
  PRIMARY KEY (id),
  KEY idx_pesan_percakapan (percakapan_id, urutan),
  CONSTRAINT fk_pesan_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE,
  CONSTRAINT fk_pesan_percakapan FOREIGN KEY (percakapan_id) REFERENCES percakapan (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS preferensi (
  toko_id INT UNSIGNED NOT NULL,
  data JSON NOT NULL,
  PRIMARY KEY (toko_id),
  CONSTRAINT fk_preferensi_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS penjualan_bulanan (
  toko_id INT UNSIGNED NOT NULL,
  bulan CHAR(7) NOT NULL,
  omzet BIGINT NULL,
  tersedia INT NULL,
  menipis INT NULL,
  habis INT NULL,
  PRIMARY KEY (toko_id, bulan),
  CONSTRAINT fk_penjualan_bulanan_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sesi login: cookie berisi token acak; database hanya menyimpan hash SHA-256-nya.
-- Catatan laporan bulanan yang sudah dikirim per toko (mencegah kirim ganda & untuk coba ulang).
CREATE TABLE IF NOT EXISTS laporan_terkirim (
  toko_id INT UNSIGNED NOT NULL,
  bulan CHAR(7) NOT NULL,
  status ENUM('Mengirim','Terkirim','Gagal') NOT NULL DEFAULT 'Mengirim',
  percobaan INT NOT NULL DEFAULT 1,
  terakhir_coba DATETIME NOT NULL,
  dikirim_pada DATETIME NULL,
  pesan VARCHAR(255) NULL,
  PRIMARY KEY (toko_id, bulan),
  CONSTRAINT fk_laporan_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sesi (
  token_hash CHAR(64) NOT NULL,
  pengguna_id VARCHAR(32) NOT NULL,
  toko_id INT UNSIGNED NOT NULL,
  kedaluwarsa DATETIME NOT NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (token_hash),
  KEY idx_sesi_kedaluwarsa (kedaluwarsa),
  CONSTRAINT fk_sesi_pengguna FOREIGN KEY (pengguna_id) REFERENCES pengguna (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Catatan login gagal untuk mengunci sementara akun/IP yang dicoba berulang kali.
CREATE TABLE IF NOT EXISTS login_gagal (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kunci VARCHAR(160) NOT NULL,
  ip VARCHAR(45) NOT NULL DEFAULT '',
  waktu DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_gagal_kunci (kunci, waktu),
  KEY idx_gagal_ip (ip, waktu)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Kode OTP sekali pakai untuk pendaftaran dan reset kata sandi (dikirim lewat email).
CREATE TABLE IF NOT EXISTS otp (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(160) NOT NULL,
  tujuan ENUM('register','reset') NOT NULL,
  kode_hash CHAR(64) NOT NULL,
  data JSON NULL,
  kedaluwarsa DATETIME NOT NULL,
  percobaan INT NOT NULL DEFAULT 0,
  terpakai TINYINT(1) NOT NULL DEFAULT 0,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_otp_email (email, tujuan, terpakai)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Pembatas laju sederhana per IP untuk aksi sensitif (pendaftaran, kirim OTP, reset sandi).
CREATE TABLE IF NOT EXISTS batas_aksi (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kunci VARCHAR(40) NOT NULL,
  ip VARCHAR(45) NOT NULL DEFAULT '',
  waktu DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_batas (kunci, ip, waktu)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Catatan setiap panggilan LLM (untuk kuota dan audit).
CREATE TABLE IF NOT EXISTS penggunaan_ai (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  toko_id INT UNSIGNED NULL,
  pengguna_id VARCHAR(32) NULL,
  waktu DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  model VARCHAR(80) NULL,
  prompt_tokens INT NOT NULL DEFAULT 0,
  completion_tokens INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_ai_toko_waktu (toko_id, waktu),
  CONSTRAINT fk_ai_toko FOREIGN KEY (toko_id) REFERENCES toko (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
