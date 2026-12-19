/* Menyusun "gambaran" (snapshot) seluruh data satu toko untuk cache frontend NADI.db.
   - Semua kueri memakai toko_id dari sesi login; tidak ada data toko lain yang ikut terbaca.
   - Data keuangan (harga beli, omzet bulanan, estimasi biaya) disaring di server untuk karyawan.
   - Bentuk data mengikuti field yang sudah dipakai UI: { id, name, sellPrice, ... }. */
const crypto = require('node:crypto');
const db = require('../db');

const DEFAULT_PREFS = { urgentDays: 5, coverWeeks: 4, showInsight: true, stockAlerts: true, animate: true };

const parseJson = (value) => (value == null ? null : typeof value === 'string' ? JSON.parse(value) : value);
/* DATETIME MySQL 'YYYY-MM-DD HH:MM:SS' -> format ISO lokal yang dipakai frontend ('YYYY-MM-DDTHH:MM:SS'). */
const toIso = (value) => (value ? String(value).replace(' ', 'T').slice(0, 19) : null);
const pad = (n) => String(n).padStart(2, '0');
/* Waktu sekarang menurut jam server, format DATETIME MySQL. */
function nowStamp(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
function dayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function addDays(date, n) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + n);
  return copy;
}
const rupiahText = (n) => `${n < 0 ? '-' : ''}Rp ${Math.abs(Math.round(n)).toLocaleString('id-ID')}`;
/* ID unik antar toko (tabel memakai PRIMARY KEY global, jadi tidak boleh hanya bergantung pada SKU/nomor). */
const newId = (prefix) => `${prefix}-${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;

function prefsFromRow(row) {
  return { ...DEFAULT_PREFS, ...(parseJson(row?.data) || {}) };
}

/* Mencatat notifikasi dan aktivitas dari dalam transaksi. */
async function addNotification(connection, tokoId, { title, body = null, forRole = null, stamp = nowStamp() }) {
  await connection.query(
    'INSERT INTO notifikasi (id, toko_id, judul, isi, tanggal, dibaca, untuk_peran) VALUES (?, ?, ?, ?, ?, 0, ?)',
    [newId('NTF'), tokoId, title, body, stamp, forRole],
  );
}
async function addActivity(connection, tokoId, { by = null, type, title, detail = null, stamp = nowStamp() }) {
  await connection.query(
    'INSERT INTO aktivitas (id, toko_id, oleh, jenis, judul, detail, tanggal) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [newId('ACT'), tokoId, by, type, title, detail, stamp],
  );
}

/* Saran jumlah beli yang sama dengan NADI.stats.suggestQty di frontend:
   cukup untuk `coverWeeks` minggu penjualan (30 hari terakhir) atau 2x stok minimum, kelipatan 5. */
async function soldQty(executor, tokoId, productId, days, now = new Date()) {
  const from = dayKey(addDays(now, -(days - 1)));
  const to = dayKey(now);
  const rows = await executor.query(
    `SELECT COALESCE(SUM(ii.qty), 0) AS qty
     FROM invoice_item ii JOIN invoice i ON i.id = ii.invoice_id
     WHERE ii.toko_id = ? AND ii.produk_id = ? AND i.status <> 'Dibatalkan' AND DATE(i.tanggal) BETWEEN ? AND ?`,
    [tokoId, productId, from, to],
  );
  return Number(rows[0][0]?.qty || 0);
}
function suggestQty(product, sold30, prefs) {
  const perDay = sold30 / 30;
  const target = Math.max(perDay * 7 * prefs.coverWeeks, product.stok_minimum * 2);
  return Math.max(5, Math.ceil(target / 5 - product.stok / 5) * 5);
}

async function getSnapshot(user) {
  const tokoId = user.toko.id;
  const isOwner = user.role === 'owner';

  const [tokoRows, prefRows, kategoriRows, produkRows, invoiceRows, itemRows, movRows, approvalRows, approvalItemRows, notifRows, actRows, salesRows, userRows, chatRows, messageRows, poRows, poItemRows] = await Promise.all([
    db.query('SELECT id, kode_toko, nama, pemilik, telepon, alamat FROM toko WHERE id = ?', [tokoId]),
    db.query('SELECT data FROM preferensi WHERE toko_id = ?', [tokoId]),
    db.query('SELECT id, nama, ikon FROM kategori WHERE toko_id = ? ORDER BY id', [tokoId]),
    db.query('SELECT * FROM produk WHERE toko_id = ? ORDER BY kategori_id IS NULL, kategori_id, nama', [tokoId]),
    db.query('SELECT * FROM invoice WHERE toko_id = ? ORDER BY tanggal, nomor', [tokoId]),
    db.query('SELECT invoice_id, produk_id, nama, satuan, qty, harga FROM invoice_item WHERE toko_id = ? ORDER BY id', [tokoId]),
    db.query('SELECT * FROM pergerakan_stok WHERE toko_id = ? ORDER BY tanggal DESC, id DESC', [tokoId]),
    db.query('SELECT * FROM approval WHERE toko_id = ? ORDER BY dibuat_pada DESC, id DESC', [tokoId]),
    db.query('SELECT * FROM approval_item WHERE toko_id = ? ORDER BY id', [tokoId]),
    db.query('SELECT * FROM notifikasi WHERE toko_id = ? AND (untuk_peran IS NULL OR untuk_peran = ?) ORDER BY tanggal DESC, id DESC', [tokoId, user.role]),
    db.query('SELECT * FROM aktivitas WHERE toko_id = ? ORDER BY tanggal DESC, id DESC', [tokoId]),
    db.query('SELECT * FROM penjualan_bulanan WHERE toko_id = ? ORDER BY bulan', [tokoId]),
    isOwner ? db.query('SELECT id, nama, email, peran, status FROM pengguna WHERE toko_id = ? ORDER BY dibuat_pada, id', [tokoId]) : Promise.resolve([]),
    /* AI Agent Chat hanya untuk owner; karyawan tidak menerima riwayat percakapan. */
    isOwner ? db.query('SELECT * FROM percakapan WHERE toko_id = ? AND pengguna_id = ? ORDER BY diperbarui_pada DESC, id DESC', [tokoId, user.id]) : Promise.resolve([]),
    isOwner
      ? db.query(
        `SELECT p.percakapan_id, p.urutan, p.peran, p.teks, p.tanggal, p.blok, p.lampiran
         FROM pesan p JOIN percakapan c ON c.id = p.percakapan_id
         WHERE p.toko_id = ? AND c.toko_id = ? AND c.pengguna_id = ? ORDER BY p.percakapan_id, p.urutan`,
        [tokoId, tokoId, user.id],
      )
      : Promise.resolve([]),
    /* PO berisi harga beli, jadi hanya dikirim ke owner. Karyawan menerima daftar kosong. */
    isOwner
      ? db.query(
        `SELECT po.*, s.nama AS pemasok_nama, s.telepon AS pemasok_telepon, s.email AS pemasok_email
         FROM purchase_order po LEFT JOIN pemasok s ON s.id = po.pemasok_id
         WHERE po.toko_id = ? ORDER BY po.dibuat_pada DESC, po.nomor DESC`,
        [tokoId],
      )
      : Promise.resolve([]),
    isOwner ? db.query('SELECT * FROM purchase_order_item WHERE toko_id = ? ORDER BY id', [tokoId]) : Promise.resolve([]),
  ]);

  const toko = tokoRows[0];
  const prefs = prefsFromRow(prefRows[0]);

  const products = produkRows.map((r) => {
    const p = {
      id: r.id, name: r.nama, sku: r.sku, unit: r.satuan, categoryId: r.kategori_id, supplier: r.pemasok || '',
      sellPrice: r.harga_jual, stock: r.stok, minStock: r.stok_minimum, image: r.gambar || '', description: r.deskripsi || '',
    };
    if (isOwner) p.buyPrice = r.harga_beli; /* harga beli hanya untuk owner */
    return p;
  });

  const itemsByInvoice = new Map();
  itemRows.forEach((r) => {
    const list = itemsByInvoice.get(r.invoice_id) || [];
    list.push({ productId: r.produk_id, name: r.nama, unit: r.satuan, qty: r.qty, price: r.harga });
    itemsByInvoice.set(r.invoice_id, list);
  });
  const invoices = invoiceRows.map((r) => ({
    id: r.id, number: r.nomor, date: toIso(r.tanggal), customer: r.pelanggan, subtotal: r.subtotal, discount: r.diskon,
    total: r.total, paymentMethod: r.metode_bayar, status: r.status, cashier: r.kasir || '', items: itemsByInvoice.get(r.id) || [],
  }));

  const itemsByApproval = new Map();
  approvalItemRows.forEach((r) => {
    const list = itemsByApproval.get(r.approval_id) || [];
    const item = { productId: r.produk_id, name: r.nama, unit: r.satuan, currentStock: r.stok_saat_ini, recommendedQty: r.qty_saran, reasoning: r.alasan || '' };
    if (isOwner) item.unitCost = r.harga_beli; /* estimasi biaya hanya untuk owner */
    list.push(item);
    itemsByApproval.set(r.approval_id, list);
  });
  const approvals = approvalRows.map((r) => {
    const product = parseJson(r.produk_baru);
    if (product && !isOwner) delete product.buyPrice;
    return {
      id: r.id, kind: r.jenis, title: r.judul, status: r.status, createdAt: toIso(r.dibuat_pada), proposedBy: r.diusulkan_oleh || '',
      decidedBy: r.diputuskan_oleh || null, decidedAt: toIso(r.diputuskan_pada), rejectReason: r.alasan_tolak || '',
      explanation: r.penjelasan || '', product: product || null, items: itemsByApproval.get(r.id) || [],
    };
  });

  const poItemsByPo = new Map();
  poItemRows.forEach((r) => {
    const list = poItemsByPo.get(r.purchase_order_id) || [];
    list.push({ productId: r.produk_id, name: r.nama, unit: r.satuan, qty: r.qty, unitCost: r.harga_beli, subtotal: r.qty * (r.harga_beli || 0) });
    poItemsByPo.set(r.purchase_order_id, list);
  });
  /* Purchase Order hanya ada di snapshot owner (berisi harga beli). */
  const purchaseOrders = poRows.map((r) => {
    const items = poItemsByPo.get(r.id) || [];
    return {
      id: r.id, number: r.nomor, approvalId: r.approval_id, status: r.status, method: r.metode || null, target: r.tujuan || '',
      sentAt: toIso(r.dikirim_pada), createdAt: toIso(r.dibuat_pada), createdBy: r.dibuat_oleh || '',
      supplier: { id: r.pemasok_id || null, name: r.pemasok_nama || '', phone: r.pemasok_telepon || '', email: r.pemasok_email || '' },
      items, total: items.reduce((sum, i) => sum + i.subtotal, 0),
    };
  });

  const messagesByChat = new Map();
  messageRows.forEach((r) => {
    const block = parseJson(r.blok) || {};
    const message = { role: r.peran, text: r.teks || '', date: toIso(r.tanggal), ...block };
    if (r.lampiran) message.attachment = r.lampiran;
    const list = messagesByChat.get(r.percakapan_id) || [];
    list.push(message);
    messagesByChat.set(r.percakapan_id, list);
  });
  const chatHistory = chatRows.map((r) => ({
    id: r.id, userId: r.pengguna_id, title: r.judul, updatedAt: toIso(r.diperbarui_pada), seeded: !!r.seed_contoh,
    messages: messagesByChat.get(r.id) || [],
  }));

  return {
    users: userRows.map((r) => ({ id: r.id, name: r.nama, email: r.email, role: r.peran, status: r.status })),
    business: {
      id: toko.id, code: toko.kode_toko, name: toko.nama, owner: toko.pemilik,
      phone: toko.telepon || '', address: toko.alamat || '', ai: prefs,
    },
    products,
    categories: kategoriRows.map((r) => ({ id: r.id, name: r.nama, icon: r.ikon || 'tag' })),
    invoices,
    /* Omzet bulanan (penjualan_bulanan.omzet) hanya untuk owner; karyawan tetap menerima jumlah status stok. */
    sales: salesRows.map((r) => ({ month: r.bulan, revenue: isOwner ? r.omzet : null, available: r.tersedia, low: r.menipis, out: r.habis })),
    stockMovements: movRows.map((r) => ({
      id: r.id, productId: r.produk_id, productName: r.nama_produk || '', date: toIso(r.tanggal), type: r.jenis, qty: r.qty,
      previousStock: r.stok_sebelum, newStock: r.stok_sesudah, reference: r.referensi || '',
    })),
    approvals,
    purchaseOrders,
    notifications: notifRows.map((r) => ({ id: r.id, title: r.judul, body: r.isi || '', date: toIso(r.tanggal), read: !!r.dibaca, forRole: r.untuk_peran || null })),
    /* Nilai penjualan pada log aktivitas tidak ditampilkan untuk karyawan. */
    activities: actRows.map((r) => ({
      id: r.id, by: r.oleh || '', type: r.jenis, title: r.judul,
      detail: !isOwner && r.jenis === 'sale' ? '' : (r.detail || ''), date: toIso(r.tanggal),
    })),
    chatHistory,
  };
}

/* Respons standar setelah perubahan data: sertakan snapshot terbaru agar cache browser ikut sinkron. */
async function respondSnapshot(user, extra = {}) {
  return { ok: true, ...extra, data: await getSnapshot(user) };
}

module.exports = {
  DEFAULT_PREFS, parseJson, toIso, nowStamp, dayKey, addDays, rupiahText, newId,
  prefsFromRow, addNotification, addActivity, soldQty, suggestQty, getSnapshot, respondSnapshot,
};
