/* Mengisi database dengan data contoh dari public/js/data.js (Toko Tani Makmur).
   Data lama di database ini DIHAPUS lalu diisi ulang; skema tidak diubah.
   Jalankan: npm run db:seed (setelah npm run db:setup) */
const bcrypt = require('bcryptjs');
const db = require('../db');
const { loadSeed } = require('../lib/seedData');

const DEMO_PASSWORD = 'nadi1234';
const PREFERENSI_AWAL = { urgentDays: 5, coverWeeks: 4, showInsight: true, stockAlerts: true, animate: true };

/* '2026-12-13T20:40:00' -> '2026-12-13 20:40:00' (format DATETIME MySQL) */
const dbTime = (iso) => String(iso).replace('T', ' ').slice(0, 19);

/* Insert banyak baris sekaligus, dipecah per 400 baris agar kueri tidak terlalu panjang. */
async function insertMany(connection, table, columns, rows) {
  const size = 400;
  for (let i = 0; i < rows.length; i += size) {
    const part = rows.slice(i, i + size);
    const placeholder = `(${columns.map(() => '?').join(', ')})`;
    const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${part.map(() => placeholder).join(', ')}`;
    await connection.query(sql, part.flat());
  }
}

(async () => {
  const seed = loadSeed();
  const tokoId = 1;
  const b = seed.business;
  const passwordHash = bcrypt.hashSync(DEMO_PASSWORD, 10);

  const counts = await db.withTransaction(async (connection) => {
    /* Hapus dari tabel anak ke induk agar foreign key tidak menghalangi. */
    for (const table of ['pesan', 'percakapan', 'purchase_order_item', 'purchase_order', 'pemasok', 'approval_item', 'approval', 'invoice_item', 'invoice', 'pergerakan_stok', 'produk', 'kategori',
      'notifikasi', 'aktivitas', 'preferensi', 'penjualan_bulanan', 'laporan_terkirim', 'sesi', 'login_gagal', 'batas_aksi', 'otp', 'penggunaan_ai', 'pengguna', 'toko']) {
      await connection.query(`DELETE FROM ${table}`);
    }

    await insertMany(connection, 'toko', ['id', 'kode_toko', 'nama', 'pemilik', 'telepon', 'alamat'],
      [[tokoId, b.code, b.name, b.owner, b.phone, b.address]]);

    await insertMany(connection, 'pengguna', ['id', 'toko_id', 'nama', 'email', 'password_hash', 'peran', 'status', 'dibuat_pada'],
      seed.users.map((u) => [u.id, tokoId, u.name, u.email.toLowerCase(), passwordHash, u.role, u.status, '2026-11-01 08:00:00']));

    await insertMany(connection, 'kategori', ['id', 'toko_id', 'nama', 'ikon'],
      seed.categories.map((c) => [c.id, tokoId, c.name, c.icon || 'tag']));

    await insertMany(connection, 'produk', ['id', 'toko_id', 'kategori_id', 'nama', 'sku', 'satuan', 'harga_beli', 'harga_jual', 'stok', 'stok_minimum', 'pemasok', 'gambar', 'deskripsi'],
      seed.products.map((p) => [p.id, tokoId, p.categoryId, p.name, p.sku, p.unit, p.buyPrice, p.sellPrice, p.stock, p.minStock, p.supplier, p.image || '', p.description || '']));

    await insertMany(connection, 'invoice', ['id', 'toko_id', 'nomor', 'tanggal', 'pelanggan', 'subtotal', 'diskon', 'total', 'metode_bayar', 'status', 'kasir'],
      seed.invoices.map((i) => [i.id, tokoId, i.number, dbTime(i.date), i.customer, i.subtotal, i.discount, i.total, i.paymentMethod, i.status, i.cashier || null]));

    const items = [];
    seed.invoices.forEach((i) => i.items.forEach((l) => items.push([tokoId, i.id, l.productId, l.name, l.unit, l.qty, l.price])));
    await insertMany(connection, 'invoice_item', ['toko_id', 'invoice_id', 'produk_id', 'nama', 'satuan', 'qty', 'harga'], items);

    await insertMany(connection, 'pergerakan_stok', ['id', 'toko_id', 'produk_id', 'nama_produk', 'tanggal', 'jenis', 'qty', 'stok_sebelum', 'stok_sesudah', 'referensi'],
      seed.stockMovements.map((m) => [m.id, tokoId, m.productId, m.productName || null, dbTime(m.date), m.type, m.qty, m.previousStock, m.newStock, m.reference || null]));

    await insertMany(connection, 'approval', ['id', 'toko_id', 'jenis', 'judul', 'status', 'dibuat_pada', 'diusulkan_oleh', 'diputuskan_oleh', 'diputuskan_pada', 'alasan_tolak', 'penjelasan', 'produk_baru'],
      seed.approvals.map((a) => [a.id, tokoId, a.kind === 'product' ? 'product' : 'purchase', a.title, a.status, dbTime(a.createdAt), a.proposedBy || null,
        a.decidedBy || null, a.decidedAt ? dbTime(a.decidedAt) : null, a.rejectReason || null, a.explanation || null, a.product ? JSON.stringify(a.product) : null]));

    const approvalItems = [];
    seed.approvals.forEach((a) => (a.items || []).forEach((i) => approvalItems.push([tokoId, a.id, i.productId, i.name, i.unit, i.currentStock, i.recommendedQty, i.unitCost, i.reasoning || ''])));
    await insertMany(connection, 'approval_item', ['toko_id', 'approval_id', 'produk_id', 'nama', 'satuan', 'stok_saat_ini', 'qty_saran', 'harga_beli', 'alasan'], approvalItems);

    await insertMany(connection, 'notifikasi', ['id', 'toko_id', 'judul', 'isi', 'tanggal', 'dibaca', 'untuk_peran'],
      seed.notifications.map((n) => [n.id, tokoId, n.title, n.body || null, dbTime(n.date), n.read ? 1 : 0, n.forRole || null]));

    await insertMany(connection, 'aktivitas', ['id', 'toko_id', 'oleh', 'jenis', 'judul', 'detail', 'tanggal'],
      seed.activities.map((a) => [a.id, tokoId, a.by || null, a.type, a.title, a.detail || null, dbTime(a.date)]));

    await insertMany(connection, 'percakapan', ['id', 'toko_id', 'pengguna_id', 'judul', 'dibuat_pada', 'diperbarui_pada', 'seed_contoh'],
      seed.chatHistory.map((c) => [c.id, tokoId, c.userId || 'USR-1', c.title, dbTime(c.messages[0]?.date || c.updatedAt), dbTime(c.updatedAt), c.seeded ? 1 : 0]));

    const messages = [];
    seed.chatHistory.forEach((c) => c.messages.forEach((m, index) => {
      const { role, text, date, ...rest } = m;
      messages.push([tokoId, c.id, index + 1, role === 'ai' ? 'ai' : 'user', text || '', dbTime(date), Object.keys(rest).length ? JSON.stringify(rest) : null, m.attachment || null]);
    }));
    await insertMany(connection, 'pesan', ['toko_id', 'percakapan_id', 'urutan', 'peran', 'teks', 'tanggal', 'blok', 'lampiran'], messages);

    await insertMany(connection, 'preferensi', ['toko_id', 'data'], [[tokoId, JSON.stringify(PREFERENSI_AWAL)]]);

    await insertMany(connection, 'penjualan_bulanan', ['toko_id', 'bulan', 'omzet', 'tersedia', 'menipis', 'habis'],
      seed.sales.map((s) => [tokoId, s.month, s.revenue, s.available, s.low, s.out]));

    return {
      toko: 1, pengguna: seed.users.length, kategori: seed.categories.length, produk: seed.products.length,
      invoice: seed.invoices.length, invoice_item: items.length, pergerakan_stok: seed.stockMovements.length,
      approval: seed.approvals.length, approval_item: approvalItems.length, notifikasi: seed.notifications.length,
      aktivitas: seed.activities.length, percakapan: seed.chatHistory.length, pesan: messages.length, penjualan_bulanan: seed.sales.length,
    };
  });

  console.log('Seed selesai. Jumlah baris:');
  Object.entries(counts).forEach(([table, count]) => console.log(`- ${table}: ${count}`));
  console.log(`Akun demo (sandi ${DEMO_PASSWORD}): ${seed.users.map((u) => `${u.email} [${u.role}/${u.status}]`).join(', ')}`);
})()
  .catch((error) => { console.error('Seed gagal:', error.message); process.exitCode = 1; })
  .finally(() => db.close());
