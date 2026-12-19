/* Kategori, produk, dan penyesuaian stok.
   Aturan peran diperiksa di sini (server), bukan hanya di tampilan:
   - owner: tambah/ubah/hapus produk & kategori, semua jenis penyesuaian stok.
   - karyawan: hanya mengajukan produk baru (lewat approval) dan mencatat penerimaan barang. */
const db = require('../db');
const { httpError } = require('../lib/httpError');
const { nowStamp, newId, prefsFromRow, addNotification, addActivity } = require('./snapshot');
const { recordLowStock, sendEmails } = require('./stockAlertService');

const MAX_IMAGE_CHARS = 400000;

function cleanProduct(values) {
  const v = values || {};
  const name = String(v.name || '').trim();
  const sku = String(v.sku || '').trim();
  const unit = String(v.unit || '').trim();
  const supplier = String(v.supplier || '').trim();
  const description = String(v.description || '').trim();
  const image = String(v.image || '');
  const categoryId = v.categoryId ? String(v.categoryId) : null;

  if (name.length < 2 || name.length > 80) throw httpError(400, 'Nama produk harus 2–80 karakter.');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,19}$/.test(sku)) throw httpError(400, 'SKU hanya boleh huruf, angka, titik, garis hubung, atau garis bawah (2–20 karakter).');
  if (!unit || unit.length > 12) throw httpError(400, 'Satuan wajib diisi (maksimal 12 karakter).');
  if (supplier.length > 60) throw httpError(400, 'Nama supplier maksimal 60 karakter.');
  if (description.length > 300) throw httpError(400, 'Deskripsi maksimal 300 karakter.');
  if (image && (image.length > MAX_IMAGE_CHARS || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image))) {
    throw httpError(400, 'Gambar tidak valid atau terlalu besar.');
  }
  const wholeNumber = (raw, label, max) => {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0 || n > max) throw httpError(400, `${label} harus bilangan bulat 0 atau lebih.`);
    return n;
  };
  return {
    name, sku, unit, supplier, description, image, categoryId,
    buyPrice: wholeNumber(v.buyPrice, 'Harga beli', 1000000000),
    sellPrice: wholeNumber(v.sellPrice, 'Harga jual', 1000000000),
    stock: wholeNumber(v.stock, 'Stok', 100000000),
    minStock: wholeNumber(v.minStock, 'Stok minimum', 100000000),
  };
}

async function assertCategory(connection, tokoId, categoryId) {
  if (!categoryId) throw httpError(400, 'Kategori wajib dipilih.');
  const [rows] = await connection.query('SELECT id FROM kategori WHERE id = ? AND toko_id = ?', [categoryId, tokoId]);
  if (!rows[0]) throw httpError(400, 'Kategori tidak ditemukan.');
}

/* --- Kategori --- */
async function saveCategory(user, body, id) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat mengubah kategori.');
  const name = String(body?.name || '').trim();
  if (!name || name.length > 80) throw httpError(400, 'Nama kategori wajib diisi (maksimal 80 karakter).');
  const duplicate = await db.one('SELECT id FROM kategori WHERE toko_id = ? AND LOWER(nama) = LOWER(?) AND id <> ?', [user.toko.id, name, id || '']);
  if (duplicate) throw httpError(400, 'Nama kategori sudah ada.');
  if (id) {
    const result = await db.query('UPDATE kategori SET nama = ? WHERE id = ? AND toko_id = ?', [name, id, user.toko.id]);
    if (!result.affectedRows) throw httpError(404, 'Kategori tidak ditemukan.');
    return id;
  }
  const newCategoryId = newId('CAT');
  await db.query('INSERT INTO kategori (id, toko_id, nama, ikon) VALUES (?, ?, ?, ?)', [newCategoryId, user.toko.id, name, 'tag']);
  return newCategoryId;
}

async function deleteCategory(user, id) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat menghapus kategori.');
  const category = await db.one('SELECT id FROM kategori WHERE id = ? AND toko_id = ?', [id, user.toko.id]);
  if (!category) return;
  const used = await db.one('SELECT COUNT(*) AS n FROM produk WHERE toko_id = ? AND kategori_id = ?', [user.toko.id, id]);
  if (Number(used.n) > 0) throw httpError(400, 'Kategori masih berisi produk.');
  await db.query('DELETE FROM kategori WHERE id = ? AND toko_id = ?', [id, user.toko.id]);
}

/* --- Produk (owner) --- */
async function saveProduct(user, body, id) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat menambah atau mengubah produk.');
  const values = cleanProduct(body);
  const productId = await db.withTransaction(async (connection) => {
    const stamp = nowStamp();
    await assertCategory(connection, user.toko.id, values.categoryId);
    const [duplicate] = await connection.query('SELECT id FROM produk WHERE toko_id = ? AND sku = ? AND id <> ?', [user.toko.id, values.sku, id || '']);
    if (duplicate[0]) throw httpError(400, 'SKU sudah dipakai produk lain.');

    if (id) {
      /* Stok produk lama tidak diubah di sini; stok hanya berubah lewat penyesuaian/invoice/approval. */
      const [result] = await connection.query(
        `UPDATE produk SET kategori_id = ?, nama = ?, sku = ?, satuan = ?, harga_beli = ?, harga_jual = ?, stok_minimum = ?, pemasok = ?, gambar = ?, deskripsi = ?
         WHERE id = ? AND toko_id = ?`,
        [values.categoryId, values.name, values.sku, values.unit, values.buyPrice, values.sellPrice, values.minStock, values.supplier, values.image, values.description, id, user.toko.id],
      );
      if (!result.affectedRows) throw httpError(404, 'Produk tidak ditemukan.');
      await addActivity(connection, user.toko.id, { by: user.name, type: 'product', title: `Produk diubah · ${values.name}`, detail: values.sku, stamp });
      return id;
    }

    const newProductId = newId('PRD');
    await connection.query(
      `INSERT INTO produk (id, toko_id, kategori_id, nama, sku, satuan, harga_beli, harga_jual, stok, stok_minimum, pemasok, gambar, deskripsi, dibuat_pada)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [newProductId, user.toko.id, values.categoryId, values.name, values.sku, values.unit, values.buyPrice, values.sellPrice, values.stock, values.minStock, values.supplier, values.image, values.description, stamp],
    );
    if (values.stock > 0) {
      await connection.query(
        `INSERT INTO pergerakan_stok (id, toko_id, produk_id, nama_produk, tanggal, jenis, qty, stok_sebelum, stok_sesudah, referensi)
         VALUES (?, ?, ?, NULL, ?, ?, ?, 0, ?, ?)`,
        [newId('MOV'), user.toko.id, newProductId, stamp, 'Penyesuaian Stok', values.stock, values.stock, 'Stok awal produk baru'],
      );
    }
    await addActivity(connection, user.toko.id, { by: user.name, type: 'product', title: `Produk ditambahkan · ${values.name}`, detail: values.sku, stamp });
    return newProductId;
  });
  return { id: productId };
}

async function deleteProduct(user, id) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat menghapus produk.');
  await db.withTransaction(async (connection) => {
    const [rows] = await connection.query('SELECT id, nama, sku FROM produk WHERE id = ? AND toko_id = ? FOR UPDATE', [id, user.toko.id]);
    const product = rows[0];
    if (!product) return;
    /* Riwayat stok tetap menyimpan nama produk setelah produknya dihapus. */
    await connection.query("UPDATE pergerakan_stok SET nama_produk = ? WHERE toko_id = ? AND produk_id = ? AND (nama_produk IS NULL OR nama_produk = '')", [product.nama, user.toko.id, id]);
    await addActivity(connection, user.toko.id, { by: user.name, type: 'product', title: `Produk dihapus · ${product.nama}`, detail: product.sku });
    await connection.query('DELETE FROM produk WHERE id = ? AND toko_id = ?', [id, user.toko.id]);
  });
}

/* --- Penyesuaian stok --- */
const STOCK_TYPES = ['Pembelian', 'Retur', 'Penyesuaian Stok'];

async function adjustStock(user, productId, body) {
  const qty = Number(body?.qty);
  const type = String(body?.type || '');
  const reference = String(body?.reference || '').trim();
  if (!Number.isInteger(qty) || qty === 0) throw httpError(400, 'Jumlah harus bilangan bulat dan bukan nol.');
  if (Math.abs(qty) > 10000000) throw httpError(400, 'Jumlah terlalu besar.');
  if (!STOCK_TYPES.includes(type)) throw httpError(400, 'Jenis perubahan stok tidak dikenal.');
  if (!reference || reference.length > 120) throw httpError(400, 'Referensi wajib diisi (maksimal 120 karakter).');
  /* Karyawan hanya boleh mencatat barang masuk dari pembelian. */
  if (user.role !== 'owner' && !(qty > 0 && type === 'Pembelian')) throw httpError(403, 'Karyawan hanya dapat mencatat penerimaan barang.');

  const alerts = await db.withTransaction(async (connection) => {
    const [rows] = await connection.query('SELECT id, nama, satuan, stok, stok_minimum, pemasok FROM produk WHERE id = ? AND toko_id = ? FOR UPDATE', [productId, user.toko.id]);
    const product = rows[0];
    if (!product) throw httpError(404, 'Produk tidak ditemukan.');
    const before = product.stok;
    const after = before + qty;
    if (after < 0) throw httpError(400, 'Stok tidak mencukupi.');
    const now = new Date();
    const stamp = nowStamp(now);
    const [prefRows] = await connection.query('SELECT data FROM preferensi WHERE toko_id = ?', [user.toko.id]);
    const prefs = prefsFromRow(prefRows[0]);
    await connection.query('UPDATE produk SET stok = ? WHERE id = ? AND toko_id = ?', [after, product.id, user.toko.id]);
    await connection.query(
      `INSERT INTO pergerakan_stok (id, toko_id, produk_id, nama_produk, tanggal, jenis, qty, stok_sebelum, stok_sesudah, referensi)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
      [newId('MOV'), user.toko.id, product.id, stamp, type, qty, before, after, reference],
    );
    await addActivity(connection, user.toko.id, {
      by: user.name, type: 'stock', title: `Stok diperbarui · ${product.nama}`, detail: `${before} → ${after} ${product.satuan}`, stamp,
    });
    const alert = await recordLowStock(connection, {
      tokoId: user.toko.id,
      product: { id: product.id, name: product.nama, unit: product.satuan, minStock: product.stok_minimum, supplier: product.pemasok },
      before,
      after,
      stamp,
      prefs,
      now,
    });
    return alert ? [alert] : [];
  });
  if (alerts.length) {
    try { await sendEmails(alerts); } catch (error) { console.error('NADI alert stok: email gagal dikirim:', error.message); }
  }
}

/* --- Pengajuan produk baru oleh karyawan (baru masuk inventori setelah disetujui owner) --- */
async function proposeProduct(user, body) {
  if (user.role === 'owner') throw httpError(400, 'Owner dapat langsung menambah produk lewat menu Tambah Produk.');
  const values = cleanProduct(body);
  await db.withTransaction(async (connection) => {
    const stamp = nowStamp();
    await assertCategory(connection, user.toko.id, values.categoryId);
    const [duplicate] = await connection.query('SELECT id FROM produk WHERE toko_id = ? AND sku = ?', [user.toko.id, values.sku]);
    if (duplicate[0]) throw httpError(400, 'SKU sudah dipakai produk lain.');
    const [pending] = await connection.query("SELECT produk_baru FROM approval WHERE toko_id = ? AND jenis = 'product' AND status = 'Pending'", [user.toko.id]);
    const skuLower = values.sku.toLowerCase();
    const same = pending.some((row) => {
      const data = typeof row.produk_baru === 'string' ? JSON.parse(row.produk_baru) : row.produk_baru;
      return String(data?.sku || '').toLowerCase() === skuLower;
    });
    if (same) throw httpError(400, 'SKU ini sudah diajukan dan menunggu persetujuan.');

    const approvalId = newId('APR');
    await connection.query(
      `INSERT INTO approval (id, toko_id, jenis, judul, status, dibuat_pada, diusulkan_oleh, penjelasan, produk_baru)
       VALUES (?, ?, 'product', ?, 'Pending', ?, ?, ?, ?)`,
      [approvalId, user.toko.id, `Produk baru: ${values.name}`, stamp, user.name,
        'Produk baru diajukan karyawan dan baru ditambahkan ke inventori setelah owner menyetujui.', JSON.stringify(values)],
    );
    await addNotification(connection, user.toko.id, {
      title: `Pengajuan produk: ${values.name}`, body: `Diajukan ${user.name}, menunggu persetujuan Anda.`, forRole: 'owner', stamp,
    });
    await addActivity(connection, user.toko.id, { by: user.name, type: 'ai', title: `Produk baru diajukan · ${values.name}`, detail: values.sku, stamp });
  });
}

module.exports = { cleanProduct, assertCategory, saveCategory, deleteCategory, saveProduct, deleteProduct, adjustStock, proposeProduct };
