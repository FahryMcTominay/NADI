/* Laporan bulanan otomatis ke owner lewat email.
   - Jatuh tempo tanggal 1 pukul config.monthlyReport.hour WIB untuk bulan sebelumnya.
   - Bila server sedang mati saat jatuh tempo, laporan dikirim susulan saat server menyala.
   - Tabel laporan_terkirim mencegah kirim ganda dan membatasi percobaan ulang (maks. 3 kali).
   - Email berisi ringkasan + tautan dasbor NADI. Tidak ada tautan wa.me ke nomor owner sendiri. */
const config = require('../config');
const db = require('../db');
const { sendMail } = require('./mailer');
const { nowStamp, newId, rupiahText } = require('./snapshot');

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const CHECK_INTERVAL_MS = 15 * 60 * 1000;
const STALE_CLAIM_MS = 10 * 60 * 1000;
const RETRY_DELAY_MS = 30 * 60 * 1000;
const RETRY_LIMIT = 3;

const esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const pad = (n) => String(n).padStart(2, '0');
const monthKey = (year, month) => {
  const d = new Date(Date.UTC(year, month - 1, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};
const prevMonthKey = (month) => {
  const [y, m] = month.split('-').map(Number);
  return monthKey(y, m - 1);
};
const monthLabel = (month) => {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};
function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  return { start: `${month}-01 00:00:00`, end: `${monthKey(y, m + 1)}-01 00:00:00` };
}

/* Bulan laporan yang sudah jatuh tempo pada waktu `now` (jam WIB). */
function dueReport(now = new Date()) {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  const year = wib.getUTCFullYear();
  const month = wib.getUTCMonth() + 1;
  const day = wib.getUTCDate();
  const hour = wib.getUTCHours();
  const dueThisMonth = day > 1 || hour >= config.monthlyReport.hour;
  return monthKey(year, dueThisMonth ? month - 1 : month - 2);
}

const parseStamp = (value) => new Date(String(value).replace(' ', 'T')).getTime();

async function claim(tokoId, month, now) {
  return db.withTransaction(async (connection) => {
    const [rows] = await connection.query(
      'SELECT * FROM laporan_terkirim WHERE toko_id = ? AND bulan = ? FOR UPDATE',
      [tokoId, month],
    );
    const row = rows[0];
    const stamp = nowStamp(now);
    if (!row) {
      await connection.query(
        "INSERT INTO laporan_terkirim (toko_id, bulan, status, percobaan, terakhir_coba) VALUES (?, ?, 'Mengirim', 1, ?)",
        [tokoId, month, stamp],
      );
      return { claimed: true, attempt: 1 };
    }
    if (row.status === 'Terkirim') return { claimed: false, status: 'Terkirim', attempted: false };
    if (Number(row.percobaan) >= RETRY_LIMIT) return { claimed: false, status: 'Gagal', attempted: false };
    const elapsed = now.getTime() - parseStamp(row.terakhir_coba);
    const minWait = row.status === 'Mengirim' ? STALE_CLAIM_MS : RETRY_DELAY_MS;
    if (!Number.isFinite(elapsed) || elapsed < minWait) return { claimed: false, status: row.status, attempted: false };
    await connection.query(
      "UPDATE laporan_terkirim SET status = 'Mengirim', percobaan = percobaan + 1, terakhir_coba = ? WHERE toko_id = ? AND bulan = ?",
      [stamp, tokoId, month],
    );
    return { claimed: true, attempt: Number(row.percobaan) + 1 };
  });
}

async function markResult(tokoId, month, ok, message, now) {
  const stamp = nowStamp(now);
  if (ok) {
    await db.query(
      "UPDATE laporan_terkirim SET status = 'Terkirim', dikirim_pada = ?, pesan = NULL WHERE toko_id = ? AND bulan = ?",
      [stamp, tokoId, month],
    );
    return;
  }
  await db.query(
    "UPDATE laporan_terkirim SET status = 'Gagal', pesan = ? WHERE toko_id = ? AND bulan = ?",
    [String(message || 'Gagal mengirim laporan.').slice(0, 255), tokoId, month],
  );
}

async function buildReport(tokoId, month) {
  const toko = await db.one('SELECT id, nama FROM toko WHERE id = ?', [tokoId]);
  if (!toko) throw new Error('Toko tidak ditemukan.');
  const owners = await db.query(
    "SELECT email FROM pengguna WHERE toko_id = ? AND peran = 'owner' AND status = 'active' ORDER BY email",
    [tokoId],
  );
  const ownerEmails = [...new Set(owners.map((o) => String(o.email || '').trim().toLowerCase()).filter(Boolean))];
  const range = monthRange(month);
  const prevRange = monthRange(prevMonthKey(month));

  const [summaryRows, prevRows, topRows, stockRows, lowRows] = await Promise.all([
    db.query(
      `SELECT COUNT(*) AS transaksi,
              COALESCE(SUM(total), 0) AS omzet,
              COALESCE(SUM(CASE WHEN status = 'Lunas' THEN total ELSE 0 END), 0) AS lunas
       FROM invoice
       WHERE toko_id = ? AND status <> 'Dibatalkan' AND tanggal >= ? AND tanggal < ?`,
      [tokoId, range.start, range.end],
    ),
    db.query(
      "SELECT COALESCE(SUM(total), 0) AS omzet FROM invoice WHERE toko_id = ? AND status <> 'Dibatalkan' AND tanggal >= ? AND tanggal < ?",
      [tokoId, prevRange.start, prevRange.end],
    ),
    db.query(
      `SELECT ii.nama, ii.satuan, SUM(ii.qty) AS qty, SUM(ii.qty * ii.harga) AS omzet
       FROM invoice_item ii JOIN invoice i ON i.id = ii.invoice_id AND i.toko_id = ii.toko_id
       WHERE ii.toko_id = ? AND i.status <> 'Dibatalkan' AND i.tanggal >= ? AND i.tanggal < ?
       GROUP BY ii.nama, ii.satuan ORDER BY qty DESC, ii.nama LIMIT 5`,
      [tokoId, range.start, range.end],
    ),
    db.query(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN stok <= 0 THEN 1 ELSE 0 END), 0) AS habis,
              COALESCE(SUM(CASE WHEN stok > 0 AND stok < stok_minimum THEN 1 ELSE 0 END), 0) AS menipis
       FROM produk WHERE toko_id = ?`,
      [tokoId],
    ),
    db.query(
      `SELECT nama, satuan, stok, stok_minimum FROM produk
       WHERE toko_id = ? AND (stok <= 0 OR stok < stok_minimum)
       ORDER BY (stok <= 0) DESC, (stok - stok_minimum) ASC, nama LIMIT 8`,
      [tokoId],
    ),
  ]);

  const transactions = Number(summaryRows[0]?.transaksi || 0);
  const revenue = Number(summaryRows[0]?.omzet || 0);
  const paidRevenue = Number(summaryRows[0]?.lunas || 0);
  const prevRevenue = Number(prevRows[0]?.omzet || 0);
  const growth = prevRevenue > 0 ? ((revenue - prevRevenue) / prevRevenue) * 100 : null;
  const topProducts = topRows.map((r) => ({
    name: r.nama, unit: r.satuan, qty: Number(r.qty || 0), revenue: Number(r.omzet || 0),
  }));
  const stock = {
    totalProducts: Number(stockRows[0]?.total || 0),
    lowCount: Number(stockRows[0]?.menipis || 0),
    outCount: Number(stockRows[0]?.habis || 0),
    items: lowRows.map((r) => ({ name: r.nama, unit: r.satuan, stock: Number(r.stok || 0), minStock: Number(r.stok_minimum || 0) })),
  };
  const label = monthLabel(month);
  const shopName = toko.nama || 'Toko';
  const appLink = `${config.appUrl}/dashboard.html`;

  return {
    tokoId, shopName, ownerEmails, month, label, transactions, revenue, paidRevenue, prevRevenue, growth,
    topProducts, stock, appLink,
  };
}

function subjectOf(report) {
  return `Laporan Bulanan NADI - ${report.label} - ${report.shopName}`;
}

function emailText(report) {
  const top = report.topProducts.length
    ? report.topProducts.map((p, i) => `${i + 1}. ${p.name}: ${p.qty} ${p.unit} (${rupiahText(p.revenue)})`).join('\n')
    : 'Belum ada penjualan pada periode ini.';
  const low = report.stock.items.length
    ? report.stock.items.map((p) => `- ${p.name}: sisa ${p.stock} ${p.unit} (minimum ${p.minStock} ${p.unit})`).join('\n')
    : '- Tidak ada produk yang menipis atau habis.';
  return [
    'Halo Owner,',
    '',
    `Berikut laporan bulanan ${report.shopName} untuk periode ${report.label}:`,
    `- Omzet: ${rupiahText(report.revenue)} (${report.transactions} transaksi)`,
    `- Sudah lunas: ${rupiahText(report.paidRevenue)}`,
    report.growth == null ? '- Pembanding bulan lalu: belum ada omzet bulan sebelumnya' : `- Perubahan dari bulan lalu: ${report.growth >= 0 ? '+' : ''}${report.growth.toFixed(1)}%`,
    '',
    'Produk terlaris:',
    top,
    '',
    `Stok: ${report.stock.lowCount} menipis, ${report.stock.outCount} habis dari ${report.stock.totalProducts} produk.`,
    low,
    '',
    `Buka NADI: ${report.appLink}`,
    '',
    `Laporan ini dikirim otomatis setiap tanggal 1 pukul ${config.monthlyReport.hour}:00 WIB untuk bulan sebelumnya.`,
  ].join('\n');
}

function emailHtml(report) {
  const rows = report.topProducts.length
    ? report.topProducts.map((p, i) => `<tr><td style="padding:6px 0">${i + 1}. ${esc(p.name)}</td><td style="padding:6px 0;text-align:right">${p.qty} ${esc(p.unit)}</td><td style="padding:6px 0;text-align:right">${esc(rupiahText(p.revenue))}</td></tr>`).join('')
    : '<tr><td colspan="3" style="padding:6px 0;color:#6B7280">Belum ada penjualan pada periode ini.</td></tr>';
  const lowRows = report.stock.items.length
    ? report.stock.items.map((p) => `<li>${esc(p.name)}: sisa <strong>${p.stock} ${esc(p.unit)}</strong> (minimum ${p.minStock} ${esc(p.unit)})</li>`).join('')
    : '<li>Tidak ada produk yang menipis atau habis.</li>';
  return `<!doctype html><html lang="id"><body style="font-family:Inter,Arial,sans-serif;background:#F8FAFC;margin:0;padding:24px;color:#111827">
    <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:24px">
      <p style="margin:0 0 4px;color:#27867F;font-weight:800;letter-spacing:.06em;font-size:12px">LAPORAN BULANAN NADI</p>
      <h2 style="margin:0 0 4px">${esc(report.label)} - ${esc(report.shopName)}</h2>
      <p style="margin:0 0 16px;color:#6B7280;font-size:13px">Ringkasan otomatis bulanan untuk owner.</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <tr><td style="padding:6px 0;color:#6B7280">Omzet</td><td style="padding:6px 0;text-align:right"><strong>${esc(rupiahText(report.revenue))}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#6B7280">Jumlah transaksi</td><td style="padding:6px 0;text-align:right">${report.transactions}</td></tr>
        <tr><td style="padding:6px 0;color:#6B7280">Sudah lunas</td><td style="padding:6px 0;text-align:right">${esc(rupiahText(report.paidRevenue))}</td></tr>
        <tr><td style="padding:6px 0;color:#6B7280">Perubahan dari bulan lalu</td><td style="padding:6px 0;text-align:right">${report.growth == null ? 'Belum ada pembanding' : `${report.growth >= 0 ? '+' : ''}${report.growth.toFixed(1)}%`}</td></tr>
      </table>
      <h3 style="margin:20px 0 8px;font-size:15px">Produk terlaris</h3>
      <table style="width:100%;border-collapse:collapse;font-size:14px">${rows}</table>
      <h3 style="margin:20px 0 8px;font-size:15px">Stok perlu perhatian</h3>
      <p style="margin:0 0 8px;font-size:14px">${report.stock.lowCount} produk menipis dan ${report.stock.outCount} produk habis dari ${report.stock.totalProducts} produk.</p>
      <ul style="margin:0;padding-left:18px;font-size:14px">${lowRows}</ul>
      <p style="margin:16px 0 0"><a href="${esc(report.appLink)}" style="color:#27867F;font-weight:700">Buka dasbor NADI</a></p>
      <p style="color:#6B7280;font-size:12px;margin-top:20px">Dikirim otomatis setiap tanggal 1 pukul ${config.monthlyReport.hour}:00 WIB untuk bulan sebelumnya.</p>
    </div></body></html>`;
}

async function sendNotification(report, now) {
  const body = `Omzet ${rupiahText(report.revenue)} dari ${report.transactions} transaksi. ${report.stock.lowCount} produk menipis, ${report.stock.outCount} habis. Dikirim ke email owner.`;
  await db.query(
    "INSERT INTO notifikasi (id, toko_id, judul, isi, tanggal, dibaca, untuk_peran) VALUES (?, ?, ?, ?, ?, 0, 'owner')",
    [newId('NTF'), report.tokoId, `Laporan bulanan ${report.label} terkirim`, body.slice(0, 300), nowStamp(now)],
  );
}

/* Kirim laporan untuk satu toko pada bulan tertentu (dipanggil scheduler atau skrip uji). */
async function sendForToko(tokoId, month, now = new Date()) {
  const claimed = await claim(tokoId, month, now);
  if (!claimed.claimed) return { tokoId, month, status: claimed.status, attempted: false };
  try {
    if (!config.mailConfigured) throw new Error('SMTP belum dikonfigurasi di server.');
    const report = await buildReport(tokoId, month);
    if (!report.ownerEmails.length) throw new Error('Email owner aktif belum ada di toko ini.');
    await sendMail({
      to: report.ownerEmails.join(', '),
      subject: subjectOf(report),
      text: emailText(report),
      html: emailHtml(report),
    });
    await markResult(tokoId, month, true, '', now);
    try {
      await sendNotification(report, now);
    } catch (error) {
      console.error('NADI laporan bulanan: notifikasi aplikasi gagal dibuat:', error.message);
    }
    return { tokoId, month, status: 'Terkirim', attempted: true, sentTo: report.ownerEmails, label: report.label };
  } catch (error) {
    await markResult(tokoId, month, false, error.message, now).catch(() => {});
    return { tokoId, month, status: 'Gagal', attempted: true, error: error.message };
  }
}

/* Cek semua toko untuk laporan bulan yang sudah jatuh tempo. */
async function runDue(now = new Date()) {
  const month = dueReport(now);
  const tokos = await db.query('SELECT id FROM toko ORDER BY id');
  const results = [];
  for (const toko of tokos) {
    try {
      results.push(await sendForToko(toko.id, month, now));
    } catch (error) {
      results.push({ tokoId: toko.id, month, status: 'Gagal', attempted: true, error: error.message });
    }
  }
  return { month, results };
}

let timer = null;
let running = false;
async function tick() {
  if (running) return;
  running = true;
  try {
    const out = await runDue(new Date());
    const sent = out.results.filter((r) => r.attempted && r.status === 'Terkirim');
    const failed = out.results.filter((r) => r.attempted && r.status === 'Gagal');
    if (sent.length) console.log(`NADI laporan bulanan ${out.month}: terkirim untuk toko ${sent.map((r) => r.tokoId).join(', ')}`);
    failed.forEach((r) => console.warn(`NADI laporan bulanan ${out.month} toko ${r.tokoId}: ${r.error}`));
  } catch (error) {
    console.error('NADI laporan bulanan gagal dijalankan:', error.message);
  } finally {
    running = false;
  }
}

function startScheduler() {
  if (!config.monthlyReport.enabled) {
    console.log('Laporan bulanan otomatis: nonaktif (MONTHLY_REPORT_ENABLED=false / bukan production).');
    return null;
  }
  if (timer) return timer;
  if (!config.mailConfigured) console.warn('NADI laporan bulanan aktif, tetapi SMTP belum dikonfigurasi.');
  console.log(`Laporan bulanan otomatis: aktif, tanggal 1 pukul ${config.monthlyReport.hour}:00 WIB.`);
  tick();
  timer = setInterval(tick, CHECK_INTERVAL_MS);
  if (timer.unref) timer.unref();
  return timer;
}

module.exports = {
  dueReport, monthLabel, monthRange, buildReport, sendForToko, runDue, startScheduler,
};
