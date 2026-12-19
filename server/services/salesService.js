/* Invoice penjualan: pembuatan invoice + pengurangan stok dalam satu transaksi,
   pembatalan oleh owner (stok dikembalikan), dan perubahan status pembayaran. */
const db = require('../db');
const { httpError } = require('../lib/httpError');
const { nowStamp, rupiahText, newId, prefsFromRow, addActivity } = require('./snapshot');
const { recordLowStock, sendEmails } = require('./stockAlertService');

const PAYMENT_METHODS = ['Tunai', 'Transfer', 'QRIS'];
const PAYMENT_STATUSES = ['Lunas', 'Belum Lunas'];

async function createInvoice(user, body) {
  const customer = String(body?.customer || '').trim() || 'Pelanggan Umum';
  if (customer.length > 120) throw httpError(400, 'Nama pelanggan maksimal 120 karakter.');
  const method = String(body?.paymentMethod || '');
  if (!PAYMENT_METHODS.includes(method)) throw httpError(400, 'Metode pembayaran tidak dikenal.');
  const status = String(body?.status || '');
  if (!PAYMENT_STATUSES.includes(status)) throw httpError(400, 'Status pembayaran tidak dikenal.');

  const lines = Array.isArray(body?.lines) ? body.lines : [];
  if (!lines.length) throw httpError(400, 'Tambahkan minimal satu produk.');
  if (lines.length > 50) throw httpError(400, 'Terlalu banyak baris produk dalam satu invoice.');
  /* Gabungkan baris dengan produk yang sama. */
  const wanted = new Map();
  lines.forEach((line) => {
    const productId = String(line?.productId || '');
    const qty = Number(line?.qty);
    if (!productId) throw httpError(400, 'Pilih produk pada setiap baris.');
    if (!Number.isInteger(qty) || qty < 1 || qty > 10000000) throw httpError(400, 'Jumlah setiap produk minimal 1.');
    wanted.set(productId, (wanted.get(productId) || 0) + qty);
  });

  const result = await db.withTransaction(async (connection) => {
    const now = new Date();
    const stamp = nowStamp(now);
    const ids = [...wanted.keys()].sort();
    const [productRows] = await connection.query(
      'SELECT id, nama, satuan, harga_jual, stok, stok_minimum, pemasok FROM produk WHERE toko_id = ? AND id IN (?) ORDER BY id FOR UPDATE',
      [user.toko.id, ids],
    );
    const products = new Map(productRows.map((p) => [p.id, p]));

    const items = [];
    for (const [productId, qty] of wanted.entries()) {
      const p = products.get(productId);
      if (!p) throw httpError(400, 'Pilih produk pada setiap baris.');
      if (qty > p.stok) throw httpError(400, `Stok ${p.nama} hanya ${p.stok} ${p.satuan}.`);
      items.push({ productId, name: p.nama, unit: p.satuan, qty, price: p.harga_jual, before: p.stok });
    }

    const subtotal = items.reduce((sum, l) => sum + l.qty * l.price, 0);
    const discount = Number(body?.discount ?? 0);
    if (!Number.isInteger(discount) || discount < 0 || discount > subtotal) throw httpError(400, 'Diskon harus antara 0 dan subtotal.');
    const total = subtotal - discount;

    /* Nomor invoice: INV-YYYY-MMDD-NNN, urut per toko per hari. */
    const y = now.getFullYear();
    const mmdd = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const prefix = `INV-${y}-${mmdd}-`;
    const [numberRows] = await connection.query('SELECT nomor FROM invoice WHERE toko_id = ? AND nomor LIKE ? FOR UPDATE', [user.toko.id, `${prefix}%`]);
    const last = numberRows.reduce((max, row) => Math.max(max, Number(row.nomor.slice(prefix.length)) || 0), 0);
    const number = prefix + String(last + 1).padStart(3, '0');

    await connection.query(
      `INSERT INTO invoice (id, toko_id, nomor, tanggal, pelanggan, subtotal, diskon, total, metode_bayar, status, kasir, dibuat_pada)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [number, user.toko.id, number, stamp, customer, subtotal, discount, total, method, status, user.name, stamp],
    );

    const [prefRows] = await connection.query('SELECT data FROM preferensi WHERE toko_id = ?', [user.toko.id]);
    const prefs = prefsFromRow(prefRows[0]);
    const alerts = [];

    for (const line of items) {
      const after = line.before - line.qty;
      await connection.query(
        'INSERT INTO invoice_item (toko_id, invoice_id, produk_id, nama, satuan, qty, harga) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [user.toko.id, number, line.productId, line.name, line.unit, line.qty, line.price],
      );
      await connection.query('UPDATE produk SET stok = ? WHERE id = ? AND toko_id = ?', [after, line.productId, user.toko.id]);
      await connection.query(
        `INSERT INTO pergerakan_stok (id, toko_id, produk_id, nama_produk, tanggal, jenis, qty, stok_sebelum, stok_sesudah, referensi)
         VALUES (?, ?, ?, NULL, ?, 'Penjualan', ?, ?, ?, ?)`,
        [newId('MOV'), user.toko.id, line.productId, stamp, -line.qty, line.before, after, number],
      );
      const product = products.get(line.productId);
      const alert = await recordLowStock(connection, {
        tokoId: user.toko.id,
        product: { id: product.id, name: product.nama, unit: product.satuan, minStock: product.stok_minimum, supplier: product.pemasok },
        before: line.before,
        after,
        stamp,
        prefs,
        now,
      });
      if (alert) alerts.push(alert);
    }

    await addActivity(connection, user.toko.id, { by: user.name, type: 'sale', title: `Penjualan baru · ${number}`, detail: rupiahText(total), stamp });
    return { id: number, number, alerts };
  });
  /* Email alert dikirim setelah transaksi commit; kegagalan SMTP tidak membatalkan penjualan. */
  if (result.alerts.length) {
    try { await sendEmails(result.alerts); } catch (error) { console.error('NADI alert stok: email gagal dikirim:', error.message); }
  }
  return { id: result.id, number: result.number };
}

async function cancelInvoice(user, id) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat membatalkan invoice.');
  await db.withTransaction(async (connection) => {
    const stamp = nowStamp();
    const [invoiceRows] = await connection.query('SELECT id, nomor, status FROM invoice WHERE id = ? AND toko_id = ? FOR UPDATE', [id, user.toko.id]);
    const invoice = invoiceRows[0];
    if (!invoice || invoice.status === 'Dibatalkan') throw httpError(400, 'Invoice tidak bisa dibatalkan.');

    const [items] = await connection.query('SELECT produk_id, qty FROM invoice_item WHERE invoice_id = ? AND toko_id = ? ORDER BY produk_id', [invoice.id, user.toko.id]);
    for (const item of items) {
      if (!item.produk_id) continue;
      const [productRows] = await connection.query('SELECT id, nama, satuan, stok FROM produk WHERE id = ? AND toko_id = ? FOR UPDATE', [item.produk_id, user.toko.id]);
      const product = productRows[0];
      if (!product) continue; /* produk sudah dihapus: riwayat tetap, stok tidak bisa dikembalikan */
      const before = product.stok;
      const after = before + item.qty;
      await connection.query('UPDATE produk SET stok = ? WHERE id = ? AND toko_id = ?', [after, product.id, user.toko.id]);
      await connection.query(
        `INSERT INTO pergerakan_stok (id, toko_id, produk_id, nama_produk, tanggal, jenis, qty, stok_sebelum, stok_sesudah, referensi)
         VALUES (?, ?, ?, NULL, ?, 'Retur', ?, ?, ?, ?)`,
        [newId('MOV'), user.toko.id, product.id, stamp, item.qty, before, after, `Batal ${invoice.nomor}`],
      );
    }
    await connection.query("UPDATE invoice SET status = 'Dibatalkan' WHERE id = ? AND toko_id = ?", [invoice.id, user.toko.id]);
    await addActivity(connection, user.toko.id, { by: user.name, type: 'sale', title: `Invoice dibatalkan · ${invoice.nomor}`, detail: 'Stok dikembalikan', stamp });
  });
}

async function setInvoiceStatus(user, id, body) {
  const status = String(body?.status || '');
  if (!PAYMENT_STATUSES.includes(status)) throw httpError(400, 'Status pembayaran tidak dikenal.');
  const result = await db.query("UPDATE invoice SET status = ? WHERE id = ? AND toko_id = ? AND status <> 'Dibatalkan'", [status, id, user.toko.id]);
  if (!result.affectedRows) {
    const exists = await db.one('SELECT id FROM invoice WHERE id = ? AND toko_id = ?', [id, user.toko.id]);
    throw httpError(400, exists ? 'Invoice yang dibatalkan tidak dapat diubah.' : 'Invoice tidak ditemukan.');
  }
}

module.exports = { createInvoice, cancelInvoice, setInvoiceStatus };
