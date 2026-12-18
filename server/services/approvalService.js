/* Pusat persetujuan. Agen/karyawan hanya dapat MENGUSULKAN (status Pending).
   Keputusan (Approved/Rejected) hanya lewat endpoint ini dan hanya untuk owner. */
const db = require('../db');
const { httpError } = require('../lib/httpError');
const { nowStamp, newId, prefsFromRow, addNotification, addActivity, soldQty, suggestQty, parseJson } = require('./snapshot');
const { cleanProduct, assertCategory } = require('./productService');
const purchaseOrderService = require('./purchaseOrderService');

/* "Pesan Ulang" pada satu produk: buat draf rekomendasi Pending dengan jumlah saran dari server. */
async function createRecommendation(user, body) {
  const productId = String(body?.productId || '');
  await db.withTransaction(async (connection) => {
    const stamp = nowStamp();
    const [rows] = await connection.query('SELECT * FROM produk WHERE id = ? AND toko_id = ? FOR UPDATE', [productId, user.toko.id]);
    const product = rows[0];
    if (!product) throw httpError(404, 'Produk tidak ditemukan.');
    const [pending] = await connection.query(
      `SELECT a.id FROM approval a JOIN approval_item i ON i.approval_id = a.id
       WHERE a.toko_id = ? AND a.status = 'Pending' AND a.jenis = 'purchase' AND i.produk_id = ? LIMIT 1`,
      [user.toko.id, productId],
    );
    if (pending[0]) throw httpError(400, 'Produk ini sudah ada di rekomendasi yang menunggu persetujuan.');

    const [prefRows] = await connection.query('SELECT data FROM preferensi WHERE toko_id = ?', [user.toko.id]);
    const prefs = prefsFromRow(prefRows[0]);
    const qty = suggestQty(product, await soldQty(connection, user.toko.id, product.id, 30), prefs);
    const title = `Restock ${product.nama} ${qty} ${product.satuan}`;
    const approvalId = newId('APR');

    await connection.query(
      `INSERT INTO approval (id, toko_id, jenis, judul, status, dibuat_pada, diusulkan_oleh, penjelasan)
       VALUES (?, ?, 'purchase', ?, 'Pending', ?, ?, ?)`,
      [approvalId, user.toko.id, title, stamp, user.name, `Jumlah saran mencakup sekitar ${prefs.coverWeeks} minggu penjualan dan stok minimum.`],
    );
    await connection.query(
      `INSERT INTO approval_item (toko_id, approval_id, produk_id, nama, satuan, stok_saat_ini, qty_saran, harga_beli, alasan)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [user.toko.id, approvalId, product.id, product.nama, product.satuan, product.stok, qty, product.harga_beli,
        `Stok ${product.stok} ${product.satuan}, minimum ${product.stok_minimum} ${product.satuan}.`],
    );
    await addNotification(connection, user.toko.id, { title: 'Rekomendasi AI menunggu persetujuan', body: `${title} · diusulkan ${user.name}`, stamp });
    await addActivity(connection, user.toko.id, { by: user.name, type: 'ai', title: 'Rekomendasi AI menunggu persetujuan', detail: product.nama, stamp });
  });
}

/* "Ajukan ke Owner / Submit for Approval" dari chat: server menyusun ulang item dari data produk asli
   (nama, stok, harga beli tidak diambil dari kiriman browser). Produk yang sudah menunggu tidak diajukan dua kali. */
async function submitRecommendation(user, body) {
  const incoming = Array.isArray(body?.items) ? body.items.slice(0, 30) : [];
  const explanation = String(body?.explanation || '').trim().slice(0, 500) || 'Jumlah saran memperhitungkan kecepatan penjualan 30 hari terakhir dan stok minimum.';
  if (!incoming.length) throw httpError(400, 'Tidak ada produk untuk diajukan.');

  const result = await db.withTransaction(async (connection) => {
    const stamp = nowStamp();
    const ids = [...new Set(incoming.map((i) => String(i?.productId || '')).filter(Boolean))];
    if (!ids.length) throw httpError(400, 'Produk dalam rekomendasi ini sudah tidak ada.');
    const [products] = await connection.query('SELECT * FROM produk WHERE toko_id = ? AND id IN (?)', [user.toko.id, ids]);
    const byId = new Map(products.map((p) => [p.id, p]));
    const [pendingItems] = await connection.query(
      `SELECT a.id, i.produk_id FROM approval a JOIN approval_item i ON i.approval_id = a.id
       WHERE a.toko_id = ? AND a.status = 'Pending' AND a.jenis = 'purchase' AND i.produk_id IN (?)`,
      [user.toko.id, ids],
    );
    const pendingByProduct = new Map(pendingItems.map((row) => [row.produk_id, row.id]));

    const fresh = [];
    const seen = new Set();
    for (const raw of incoming) {
      const id = String(raw?.productId || '');
      if (!id || seen.has(id) || pendingByProduct.has(id)) continue;
      const p = byId.get(id);
      if (!p) continue;
      seen.add(id);
      let qty = Number(raw?.recommendedQty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 1000000) {
        const [prefRows] = await connection.query('SELECT data FROM preferensi WHERE toko_id = ?', [user.toko.id]);
        qty = suggestQty(p, await soldQty(connection, user.toko.id, p.id, 30), prefsFromRow(prefRows[0]));
      }
      const reasoning = String(raw?.reasoning || '').trim().slice(0, 500)
        || `Stok ${p.stok} ${p.satuan}, minimum ${p.stok_minimum} ${p.satuan}.`;
      fresh.push({ product: p, qty, reasoning });
    }

    if (!fresh.length) {
      const existing = ids.map((id) => pendingByProduct.get(id)).find(Boolean);
      if (existing) return { approvalId: existing, existing: true };
      throw httpError(400, 'Produk dalam rekomendasi ini sudah tidak ada.');
    }

    const title = fresh.length === 1 ? `Restock ${fresh[0].product.nama}` : `Restock ${fresh.length} produk`;
    const newApprovalId = newId('APR');
    await connection.query(
      `INSERT INTO approval (id, toko_id, jenis, judul, status, dibuat_pada, diusulkan_oleh, penjelasan)
       VALUES (?, ?, 'purchase', ?, 'Pending', ?, ?, ?)`,
      [newApprovalId, user.toko.id, title, stamp, user.name, explanation],
    );
    for (const item of fresh) {
      const p = item.product;
      await connection.query(
        `INSERT INTO approval_item (toko_id, approval_id, produk_id, nama, satuan, stok_saat_ini, qty_saran, harga_beli, alasan)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [user.toko.id, newApprovalId, p.id, p.nama, p.satuan, p.stok, item.qty, p.harga_beli, item.reasoning],
      );
    }
    await addNotification(connection, user.toko.id, { title: 'Rekomendasi AI menunggu persetujuan', body: `${title} · diusulkan ${user.name}`, stamp });
    await addActivity(connection, user.toko.id, { by: user.name, type: 'ai', title: 'Rekomendasi AI menunggu persetujuan', detail: `${fresh.length} produk`, stamp });
    return { approvalId: newApprovalId };
  });
  return result;
}

/* Keputusan owner. Untuk pengajuan produk baru, produk dibuat di transaksi yang sama setelah disetujui. */
async function decideApproval(user, id, body) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat menyetujui atau menolak rekomendasi.');
  const status = String(body?.status || '');
  if (!['Approved', 'Rejected'].includes(status)) throw httpError(400, 'Status tidak dikenal.');
  const reason = String(body?.reason || '').trim().slice(0, 255);

  await db.withTransaction(async (connection) => {
    const stamp = nowStamp();
    const [rows] = await connection.query('SELECT * FROM approval WHERE id = ? AND toko_id = ? FOR UPDATE', [id, user.toko.id]);
    const approval = rows[0];
    if (!approval) throw httpError(404, 'Rekomendasi tidak ditemukan.');
    if (approval.status !== 'Pending') throw httpError(400, 'Rekomendasi ini sudah diputuskan.');

    if (approval.jenis === 'product' && status === 'Approved') {
      const values = cleanProduct(parseJson(approval.produk_baru) || {});
      await assertCategory(connection, user.toko.id, values.categoryId);
      const [duplicate] = await connection.query('SELECT id FROM produk WHERE toko_id = ? AND sku = ?', [user.toko.id, values.sku]);
      if (duplicate[0]) throw httpError(400, 'SKU sudah dipakai produk lain.');
      const productId = newId('PRD');
      await connection.query(
        `INSERT INTO produk (id, toko_id, kategori_id, nama, sku, satuan, harga_beli, harga_jual, stok, stok_minimum, pemasok, gambar, deskripsi, dibuat_pada)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [productId, user.toko.id, values.categoryId, values.name, values.sku, values.unit, values.buyPrice, values.sellPrice, values.stock, values.minStock, values.supplier, values.image, values.description, stamp],
      );
      if (values.stock > 0) {
        await connection.query(
          `INSERT INTO pergerakan_stok (id, toko_id, produk_id, nama_produk, tanggal, jenis, qty, stok_sebelum, stok_sesudah, referensi)
           VALUES (?, ?, ?, NULL, ?, 'Penyesuaian Stok', ?, 0, ?, ?)`,
          [newId('MOV'), user.toko.id, productId, stamp, values.stock, values.stock, 'Stok awal produk baru'],
        );
      }
      await addActivity(connection, user.toko.id, {
        by: approval.diusulkan_oleh || user.name, type: 'product', title: `Produk ditambahkan · ${values.name}`, detail: values.sku, stamp,
      });
    }

    await connection.query(
      'UPDATE approval SET status = ?, diputuskan_oleh = ?, diputuskan_pada = ?, alasan_tolak = ? WHERE id = ? AND toko_id = ?',
      [status, user.name, stamp, status === 'Rejected' ? reason : null, approval.id, user.toko.id],
    );
    const label = approval.jenis === 'product' ? 'Produk baru' : 'Rekomendasi';
    const verb = status === 'Approved' ? 'disetujui' : 'ditolak';
    /* Aksi permanen setelah persetujuan: PO dibuat dari item approval, dikelompokkan per pemasok.
       Stok TIDAK diubah di sini; barang masuk dicatat terpisah saat barang benar-benar datang. */
    if (approval.jenis === 'purchase' && status === 'Approved') {
      await purchaseOrderService.createForApproval(connection, user.toko.id, approval, user.name);
    }
    await addNotification(connection, user.toko.id, { title: `${label} ${verb}`, body: approval.judul, stamp });
    await addActivity(connection, user.toko.id, { by: user.name, type: 'ai', title: `${label} ${verb}`, detail: approval.judul, stamp });
  });
}

module.exports = { createRecommendation, submitRecommendation, decideApproval };
