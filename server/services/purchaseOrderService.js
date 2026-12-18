/* Purchase Order (PO) untuk pembelian yang SUDAH disetujui owner.
   - PO dibuat otomatis saat approval berstatus Approved (dikelompokkan per pemasok).
   - PO tidak pernah mengubah stok; stok baru berubah lewat "Barang Masuk" setelah barang datang.
   - Pengiriman: WhatsApp (membuka wa.me dengan pesan siap kirim) atau email lewat SMTP.
   - Kontak pemasok disimpan per toko dan sengaja kosong pada data contoh (bukan kontak asli). */
const db = require('../db');
const { httpError } = require('../lib/httpError');
const { nowStamp, newId, rupiahText, addNotification, addActivity } = require('./snapshot');
const { sendMail } = require('./mailer');

const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RULE = /^[0-9+\-\s()]{8,20}$/;
const NO_SUPPLIER = 'Tanpa pemasok';

const esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* 0812-3456-7890 / +62 812 3456 7890 -> 6281234567890 (format wa.me). */
function normalizePhone(raw) {
  let digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith('8')) digits = `62${digits}`;
  if (!digits.startsWith('62') || digits.length < 10 || digits.length > 15) return '';
  return digits;
}

const dayStamp = (stamp) => stamp.slice(0, 10).replace(/-/g, '');
const dateText = (stamp) => `${stamp.slice(8, 10)}/${stamp.slice(5, 7)}/${stamp.slice(0, 4)}`;

/* Pastikan baris pemasok ada; kontak dibiarkan kosong sampai owner mengisinya. */
async function ensureSupplier(connection, tokoId, name) {
  const [rows] = await connection.query('SELECT id, nama, telepon, email FROM pemasok WHERE toko_id = ? AND nama = ?', [tokoId, name]);
  if (rows[0]) return rows[0];
  const id = newId('SUP');
  await connection.query('INSERT INTO pemasok (id, toko_id, nama) VALUES (?, ?, ?)', [id, tokoId, name]);
  return { id, nama: name, telepon: null, email: null };
}

/* Nomor urut PO per toko per hari: PO-20261218-001. */
async function nextNumber(connection, tokoId, stamp) {
  const prefix = `PO-${dayStamp(stamp)}-`;
  const [rows] = await connection.query(
    'SELECT nomor FROM purchase_order WHERE toko_id = ? AND nomor LIKE ? ORDER BY nomor DESC LIMIT 1',
    [tokoId, `${prefix}%`],
  );
  const last = rows[0] ? Number(rows[0].nomor.slice(prefix.length)) : 0;
  return `${prefix}${String((Number.isFinite(last) ? last : 0) + 1).padStart(3, '0')}`;
}

/* Membuat PO dari approval yang sudah Approved. Dipanggil di dalam transaksi keputusan owner
   dan juga oleh endpoint "Buat PO" untuk rekomendasi lama. Aman dipanggil berulang. */
async function createForApproval(connection, tokoId, approval, byName) {
  const [existing] = await connection.query('SELECT id FROM purchase_order WHERE toko_id = ? AND approval_id = ? LIMIT 1', [tokoId, approval.id]);
  if (existing[0]) return { created: 0, numbers: [] };

  const [items] = await connection.query(
    `SELECT i.produk_id, i.nama, i.satuan, i.qty_saran, i.harga_beli, p.pemasok
     FROM approval_item i
     LEFT JOIN produk p ON p.id = i.produk_id AND p.toko_id = i.toko_id
     WHERE i.toko_id = ? AND i.approval_id = ? ORDER BY i.id`,
    [tokoId, approval.id],
  );
  if (!items.length) return { created: 0, numbers: [] };

  const groups = new Map();
  for (const item of items) {
    const name = String(item.pemasok || '').trim() || NO_SUPPLIER;
    const list = groups.get(name) || [];
    list.push(item);
    groups.set(name, list);
  }

  const stamp = nowStamp();
  const numbers = [];
  for (const [supplierName, list] of groups) {
    const supplier = await ensureSupplier(connection, tokoId, supplierName);
    let inserted = false;
    for (let attempt = 0; attempt < 5 && !inserted; attempt += 1) {
      const nomor = await nextNumber(connection, tokoId, stamp);
      const id = newId('PO');
      try {
        await connection.query(
          `INSERT INTO purchase_order (id, toko_id, approval_id, pemasok_id, nomor, status, dibuat_pada, dibuat_oleh)
           VALUES (?, ?, ?, ?, ?, 'Draft', ?, ?)`,
          [id, tokoId, approval.id, supplier.id, nomor, stamp, byName || null],
        );
        for (const item of list) {
          await connection.query(
            `INSERT INTO purchase_order_item (toko_id, purchase_order_id, produk_id, nama, satuan, qty, harga_beli)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [tokoId, id, item.produk_id, item.nama, item.satuan, item.qty_saran, item.harga_beli],
          );
        }
        numbers.push(nomor);
        inserted = true;
      } catch (error) {
        /* Nomor bentrok (permintaan bersamaan): coba nomor berikutnya. */
        if (error.code !== 'ER_DUP_ENTRY') throw error;
      }
    }
    if (!inserted) throw httpError(500, 'Gagal membuat nomor Purchase Order. Coba lagi.');
  }

  if (numbers.length) {
    await addNotification(connection, tokoId, {
      title: 'Purchase Order siap dikirim',
      body: `${numbers.join(', ')} · ${approval.judul}`.slice(0, 300),
      forRole: 'owner',
      stamp,
    });
    await addActivity(connection, tokoId, {
      by: byName || null, type: 'purchase', title: 'Purchase Order dibuat',
      detail: `${numbers.length} PO · ${approval.judul}`, stamp,
    });
  }
  return { created: numbers.length, numbers };
}

/* Endpoint owner: buat PO untuk rekomendasi yang sudah Approved (termasuk data lama). */
async function createPurchaseOrders(user, approvalId) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat membuat Purchase Order.');
  return db.withTransaction(async (connection) => {
    const [rows] = await connection.query('SELECT * FROM approval WHERE id = ? AND toko_id = ? FOR UPDATE', [approvalId, user.toko.id]);
    const approval = rows[0];
    if (!approval) throw httpError(404, 'Rekomendasi tidak ditemukan.');
    if (approval.jenis !== 'purchase') throw httpError(400, 'Pengajuan produk baru tidak memakai Purchase Order.');
    if (approval.status !== 'Approved') throw httpError(400, 'Setujui rekomendasi dulu sebelum membuat Purchase Order.');
    return createForApproval(connection, user.toko.id, approval, user.name);
  });
}

/* Simpan kontak pemasok untuk sebuah PO (nomor WhatsApp dan/atau email). Boleh kosong untuk menghapus. */
async function saveSupplier(user, poId, body) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat mengubah kontak pemasok.');
  const po = await db.one('SELECT pemasok_id FROM purchase_order WHERE id = ? AND toko_id = ?', [poId, user.toko.id]);
  if (!po) throw httpError(404, 'Purchase Order tidak ditemukan.');
  if (!po.pemasok_id) throw httpError(404, 'Pemasok untuk Purchase Order ini tidak ditemukan.');
  const phone = String(body?.phone || '').trim();
  const email = String(body?.email || '').trim().toLowerCase();
  if (phone && !PHONE_RULE.test(phone)) throw httpError(400, 'Nomor telepon pemasok tidak valid (8–20 digit).');
  if (email && !EMAIL_RULE.test(email)) throw httpError(400, 'Email pemasok tidak valid.');
  await db.query('UPDATE pemasok SET telepon = ?, email = ? WHERE id = ? AND toko_id = ?', [phone || null, email || null, po.pemasok_id, user.toko.id]);
}

async function poContext(tokoId, id) {
  const rows = await db.query(
    `SELECT po.*, s.nama AS pemasok_nama, s.telepon AS pemasok_telepon, s.email AS pemasok_email
     FROM purchase_order po LEFT JOIN pemasok s ON s.id = po.pemasok_id
     WHERE po.id = ? AND po.toko_id = ?`,
    [id, tokoId],
  );
  const po = rows[0];
  if (!po) throw httpError(404, 'Purchase Order tidak ditemukan.');
  const items = await db.query('SELECT * FROM purchase_order_item WHERE toko_id = ? AND purchase_order_id = ? ORDER BY id', [tokoId, id]);
  const toko = await db.one('SELECT nama, pemilik, telepon, alamat FROM toko WHERE id = ?', [tokoId]);
  return { po, items, toko };
}

function waMessage(po, items, toko) {
  const lines = [
    `*PURCHASE ORDER ${po.nomor}*`,
    toko.nama,
    toko.alamat || '',
    `Tanggal: ${dateText(po.dibuat_pada)}`,
    '',
    `Kepada: ${po.pemasok_nama || NO_SUPPLIER}`,
    'Halo, kami ingin memesan:',
    '',
  ];
  items.forEach((item, index) => {
    const subtotal = Number(item.qty) * Number(item.harga_beli || 0);
    lines.push(`${index + 1}. ${item.nama}`);
    lines.push(`   ${item.qty} ${item.satuan} x ${rupiahText(Number(item.harga_beli || 0))} = ${rupiahText(subtotal)}`);
  });
  const total = items.reduce((sum, item) => sum + Number(item.qty) * Number(item.harga_beli || 0), 0);
  lines.push('', `Total estimasi: ${rupiahText(total)}`);
  lines.push('', 'Mohon konfirmasi ketersediaan dan tanggal pengiriman. Terima kasih.');
  return lines.join('\n').trim();
}

function emailContent(po, items, toko) {
  const total = items.reduce((sum, item) => sum + Number(item.qty) * Number(item.harga_beli || 0), 0);
  const text = waMessage(po, items, toko).replace(/\*/g, '');
  const rows = items.map((item) => {
    const subtotal = Number(item.qty) * Number(item.harga_beli || 0);
    return `<tr><td>${esc(item.nama)}</td><td align="right">${item.qty} ${esc(item.satuan)}</td>
      <td align="right">${rupiahText(Number(item.harga_beli || 0))}</td><td align="right">${rupiahText(subtotal)}</td></tr>`;
  }).join('');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:640px">
    <h2 style="margin:0 0 4px">PURCHASE ORDER ${esc(po.nomor)}</h2>
    <p style="margin:0 0 12px;color:#555">${esc(toko.nama)}<br>${esc(toko.alamat || '')}<br>Tanggal: ${dateText(po.dibuat_pada)}</p>
    <p>Kepada: <strong>${esc(po.pemasok_nama || NO_SUPPLIER)}</strong></p>
    <p>Halo, kami ingin memesan:</p>
    <table cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px">
      <thead><tr style="background:#ECFDF5"><th align="left">Produk</th><th align="right">Jumlah</th><th align="right">Harga</th><th align="right">Subtotal</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p style="text-align:right;font-size:16px"><strong>Total estimasi: ${rupiahText(total)}</strong></p>
    <p>Mohon konfirmasi ketersediaan dan tanggal pengiriman. Terima kasih.</p>
  </div>`;
  return { subject: `Purchase Order ${po.nomor} · ${toko.nama}`, text, html };
}

async function recordSent(user, po, method, target, status) {
  await db.withTransaction(async (connection) => {
    const stamp = nowStamp();
    await connection.query(
      'UPDATE purchase_order SET status = ?, metode = ?, tujuan = ?, dikirim_pada = ? WHERE id = ? AND toko_id = ?',
      [status, method, target, stamp, po.id, user.toko.id],
    );
    await addActivity(connection, user.toko.id, {
      by: user.name,
      type: 'purchase',
      title: method === 'whatsapp' ? `PO ${po.nomor} dibuka di WhatsApp` : `PO ${po.nomor} dikirim lewat email`,
      detail: po.pemasok_nama || '',
      stamp,
    });
  });
}

/* Kirim PO. WhatsApp mengembalikan tautan wa.me untuk dibuka browser (pesan sudah terisi);
   email benar-benar dikirim lewat SMTP. Bila kontak belum ada, server menolak dengan jujur. */
async function sendPurchaseOrder(user, id, body) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat mengirim Purchase Order.');
  const method = String(body?.method || '');
  if (!['whatsapp', 'email'].includes(method)) throw httpError(400, 'Pilih metode pengiriman WhatsApp atau email.');

  const { po, items, toko } = await poContext(user.toko.id, id);
  if (!items.length) throw httpError(400, 'Purchase Order ini tidak memiliki item.');

  if (method === 'whatsapp') {
    const phone = normalizePhone(po.pemasok_telepon);
    if (!phone) throw httpError(400, 'Nomor WhatsApp pemasok belum diisi. Lengkapi kontak pemasok di halaman ini.');
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(waMessage(po, items, toko))}`;
    await recordSent(user, po, 'whatsapp', phone, 'Dibuka');
    return { url };
  }

  const email = String(po.pemasok_email || '').trim();
  if (!EMAIL_RULE.test(email)) throw httpError(400, 'Email pemasok belum diisi atau tidak valid. Lengkapi kontak pemasok di halaman ini.');
  const messageId = await sendMail({ to: email, ...emailContent(po, items, toko) });
  await recordSent(user, po, 'email', email, 'Terkirim');
  return { messageId };
}

module.exports = {
  NO_SUPPLIER, normalizePhone, createForApproval, createPurchaseOrders, saveSupplier, sendPurchaseOrder,
};
