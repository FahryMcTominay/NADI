/* Alert stok rendah ke owner.
   - Dipanggil dari dalam transaksi penjualan / penyesuaian stok saat stok melewati batas minimum.
   - Notifikasi & aktivitas ikut transaksi database; email dikirim setelah commit agar kegagalan SMTP
     tidak membatalkan penjualan atau perubahan stok.
   - Email otomatis ke email owner aktif. Tautan wa.me diarahkan ke nomor WhatsApp PEMASOK produk
     (bila sudah diisi di menu Pembelian), dengan pesan restock siap kirim; pengirim tetap owner dan
     owner tetap menekan kirim di WhatsApp. Tidak ada tautan wa.me ke nomor owner sendiri.
   - Tidak memanggil LLM: kalimat "NADI AI" dan saran restock memakai aturan yang sama dengan AI
     (penjualan 30 hari + preferensi coverWeeks), jadi hemat kuota. */
const config = require('../config');
const db = require('../db');
const { sendMail } = require('./mailer');
const { addNotification, addActivity, soldQty, suggestQty } = require('./snapshot');
const { normalizePhone } = require('../lib/phone');

const esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function lowStockCrossed(before, after, minStock) {
  const min = Number(minStock) || 0;
  return Number(before) >= min && Number(after) < min;
}

/* Catat alert di dalam transaksi. Mengembalikan data alert untuk dikirim lewat email setelah commit. */
async function recordLowStock(connection, { tokoId, product, before, after, stamp, prefs, now = new Date() }) {
  if (!prefs?.stockAlerts) return null;
  if (!lowStockCrossed(before, after, product.minStock)) return null;

  const minStock = Number(product.minStock) || 0;
  const sold30 = await soldQty(connection, tokoId, product.id, 30, now);
  const suggestion = suggestQty({ stok: after, stok_minimum: minStock }, sold30, prefs);
  const title = `${after <= 0 ? 'Stok habis' : 'Stok menipis'}: ${product.name}`;
  const body = `Sisa ${after} ${product.unit} (minimum ${minStock}). NADI AI menyarankan restock ${suggestion} ${product.unit}.`;

  await addNotification(connection, tokoId, { title, body, forRole: 'owner', stamp });
  await addActivity(connection, tokoId, {
    by: 'NADI AI',
    type: 'stock',
    title: `AI alert stok · ${product.name}`,
    detail: `${before} → ${after} ${product.unit} · saran restock ${suggestion} ${product.unit}`,
    stamp,
  });

  return {
    tokoId,
    product: {
      id: product.id,
      name: product.name,
      unit: product.unit,
      minStock,
      supplier: String(product.supplier || '').trim(),
    },
    before: Number(before),
    after: Number(after),
    suggestion,
  };
}

async function ownerContact(tokoId) {
  const [toko, owners] = await Promise.all([
    db.one('SELECT nama FROM toko WHERE id = ?', [tokoId]),
    db.query("SELECT email FROM pengguna WHERE toko_id = ? AND peran = 'owner' AND status = 'active' ORDER BY email", [tokoId]),
  ]);
  const emails = [...new Set(owners.map((o) => String(o.email || '').trim().toLowerCase()).filter(Boolean))];
  return { shopName: toko?.nama || 'Toko', emails };
}

/* Kontak WhatsApp pemasok produk (dari menu Pembelian). Kosong bila pemasok belum diisi nomornya. */
async function supplierContact(tokoId, supplierName) {
  const name = String(supplierName || '').trim();
  if (!name) return { name: '', phone: '' };
  const rows = await db.query('SELECT telepon FROM pemasok WHERE toko_id = ? AND nama = ? LIMIT 1', [tokoId, name]);
  return { name, phone: normalizePhone(rows[0]?.telepon) };
}

function supplierWaText(alert, shopName, supplierName) {
  return [
    `Halo ${supplierName || 'Pemasok'}, kami dari ${shopName}.`,
    `Stok ${alert.product.name} tinggal ${alert.after} ${alert.product.unit} (minimum ${alert.product.minStock} ${alert.product.unit}).`,
    `Mohon kesediaan restock ${alert.suggestion} ${alert.product.unit}. Terima kasih.`,
  ].join(' ');
}

function supplierWaUrl(alert, shopName, supplier) {
  if (!supplier?.phone) return '';
  return `https://wa.me/${supplier.phone}?text=${encodeURIComponent(supplierWaText(alert, shopName, supplier.name))}`;
}

function noWaNote(supplier) {
  return supplier.name
    ? `Nomor WhatsApp pemasok ${supplier.name} belum diisi di menu Pembelian (Purchase Order).`
    : 'Produk ini belum memiliki data pemasok.';
}

function emailText(alert, contact, supplier, waUrl) {
  const link = `${config.appUrl}/pages/products.html?status=${alert.after <= 0 ? 'Habis' : 'Menipis'}`;
  return [
    'Halo Owner,',
    '',
    `NADI AI mendeteksi ${alert.after <= 0 ? 'stok habis' : 'stok menipis'} di ${contact.shopName}:`,
    `- Produk: ${alert.product.name}`,
    `- Sisa stok: ${alert.after} ${alert.product.unit}`,
    `- Stok minimum: ${alert.product.minStock} ${alert.product.unit}`,
    `- Saran restock: ${alert.suggestion} ${alert.product.unit}`,
    '',
    `Buka NADI: ${link}`,
    waUrl
      ? `Pesan pemasok via WhatsApp (${supplier.name}, tekan kirim di WhatsApp): ${waUrl}`
      : noWaNote(supplier),
    '',
    'Alert ini dibuat otomatis oleh NADI. Stok belum berubah sampai barang masuk dicatat.',
  ].join('\n');
}

function emailHtml(alert, contact, supplier, waUrl) {
  const link = `${config.appUrl}/pages/products.html?status=${alert.after <= 0 ? 'Habis' : 'Menipis'}`;
  const status = alert.after <= 0 ? 'Stok habis' : 'Stok menipis';
  const wa = waUrl
    ? `<p style="margin:16px 0"><a href="${esc(waUrl)}" style="background:#27867F;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">Pesan pemasok via WhatsApp</a></p>
       <p style="color:#6B7280;font-size:12px">Membuka WhatsApp ke nomor pemasok ${esc(supplier.name)}; Anda tetap menekan tombol kirim di WhatsApp.</p>`
    : `<p style="color:#6B7280;font-size:12px;margin:16px 0 0">${esc(noWaNote(supplier))}</p>`;
  return `<!doctype html><html lang="id"><body style="font-family:Inter,Arial,sans-serif;background:#F8FAFC;margin:0;padding:24px;color:#111827">
    <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:24px">
      <p style="margin:0 0 4px;color:#27867F;font-weight:800;letter-spacing:.06em;font-size:12px">NADI AI ALERT</p>
      <h2 style="margin:0 0 16px">${esc(status)}: ${esc(alert.product.name)}</h2>
      <p style="margin:0 0 12px">Halo Owner, NADI AI mendeteksi stok rendah di <strong>${esc(contact.shopName)}</strong>.</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <tr><td style="padding:6px 0;color:#6B7280">Sisa stok</td><td style="padding:6px 0;text-align:right"><strong>${alert.after} ${esc(alert.product.unit)}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#6B7280">Stok minimum</td><td style="padding:6px 0;text-align:right">${alert.product.minStock} ${esc(alert.product.unit)}</td></tr>
        <tr><td style="padding:6px 0;color:#6B7280">Saran restock</td><td style="padding:6px 0;text-align:right"><strong>${alert.suggestion} ${esc(alert.product.unit)}</strong></td></tr>
      </table>
      <p style="margin:16px 0 0"><a href="${esc(link)}" style="color:#27867F;font-weight:700">Buka halaman produk di NADI</a></p>
      ${wa}
      <p style="color:#6B7280;font-size:12px;margin-top:20px">Alert ini dibuat otomatis. Stok belum berubah sampai barang masuk dicatat lewat NADI.</p>
    </div></body></html>`;
}

/* Kirim email alert untuk daftar alert yang sudah tercatat. Tidak pernah melempar agar tidak mengganggu penjualan. */
async function sendEmails(alerts) {
  if (!Array.isArray(alerts) || !alerts.length) return { sent: 0, skipped: 0, failed: 0 };
  if (!config.mailConfigured) {
    console.warn('NADI alert stok: SMTP belum dikonfigurasi; hanya notifikasi aplikasi yang dibuat.');
    return { sent: 0, skipped: alerts.length, failed: 0 };
  }
  let sent = 0, failed = 0;
  for (const alert of alerts) {
    try {
      const [contact, supplier] = await Promise.all([
        ownerContact(alert.tokoId),
        supplierContact(alert.tokoId, alert.product.supplier),
      ]);
      if (!contact.emails.length) { failed++; continue; }
      const waUrl = supplierWaUrl(alert, contact.shopName, supplier);
      await sendMail({
        to: contact.emails.join(', '),
        subject: `NADI: ${alert.after <= 0 ? 'Stok habis' : 'Stok menipis'} · ${alert.product.name}`,
        text: emailText(alert, contact, supplier, waUrl),
        html: emailHtml(alert, contact, supplier, waUrl),
      });
      sent++;
    } catch (error) {
      failed++;
      console.error(`NADI alert stok email gagal (${alert.product?.name || 'produk'}):`, error.message);
    }
  }
  return { sent, failed, skipped: 0 };
}

module.exports = {
  recordLowStock, sendEmails, lowStockCrossed, supplierContact, supplierWaText, supplierWaUrl,
};
