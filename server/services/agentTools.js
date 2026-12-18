/* Alat baca (read-only) untuk agen NADI.
   - Semua kueri memfilter toko_id dari sesi login (user.toko.id).
   - Data keuangan (harga beli, omzet, margin, estimasi biaya) hanya disertakan untuk owner.
   - Setiap alat mengembalikan { data, block }:
       data  = ringkasan JSON kecil yang dikirim ke LLM (hemat token),
       block = potongan tampilan chat { stats, table, bars, recommendation, link } yang disusun server. */
const db = require('../db');
const { dayKey, addDays, rupiahText, prefsFromRow, suggestQty } = require('./snapshot');

const MONTHS = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];
const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const TOOL_STEPS = {
  cari_produk: 'Mencari produk',
  stok_produk: 'Mengecek stok produk',
  produk_menipis: 'Memeriksa produk menipis',
  ringkasan_penjualan: 'Mengambil ringkasan penjualan',
  produk_terlaris: 'Mengambil produk terlaris',
  laporan_bulanan: 'Menyusun laporan bulanan',
  hitung_kebutuhan_belanja: 'Menghitung kebutuhan belanja',
};

const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'cari_produk',
      description: 'Cari produk di toko berdasarkan nama, SKU, kategori, atau pemasok. Hasil berisi id produk, stok, status, dan harga jual (maks. 8 produk).',
      parameters: {
        type: 'object',
        properties: { kata_kunci: { type: ['string', 'null'], description: 'Kata kunci nama produk, SKU, kategori, atau pemasok.' } },
        required: ['kata_kunci'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'stok_produk',
      description: 'Lihat detail stok satu produk berdasarkan id produk: stok, minimum, status, penjualan 30 hari, perkiraan habis, dan saran restock. Cari id dulu dengan cari_produk bila belum tahu.',
      parameters: {
        type: 'object',
        properties: { id: { type: ['string', 'null'], description: 'ID produk, mis. PRD-BRS-001.' } },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'produk_menipis',
      description: 'Daftar produk yang stoknya menipis atau habis, bisa disaring nama kategori. Hasil berisi stok, minimum, perkiraan habis, dan saran jumlah restock.',
      parameters: {
        type: 'object',
        properties: { kategori: { type: ['string', 'null'], description: 'Nama kategori (opsional), mis. Pupuk. Boleh dikirim sebagai null.' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'ringkasan_penjualan',
      description: 'Ringkasan penjualan beberapa hari terakhir: jumlah invoice, item terjual, produk terlaris. Omzet hanya diberikan untuk owner.',
      parameters: {
        type: 'object',
        properties: { hari: { type: ['integer', 'null'], minimum: 1, maximum: 90, description: 'Jumlah hari terakhir (1-90), bawaan 7.' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'produk_terlaris',
      description: 'Daftar 5 produk terlaris pada 7 hari terakhir atau bulan kalender berjalan. Omzet hanya diberikan untuk owner.',
      parameters: {
        type: 'object',
        properties: { periode: { type: ['string', 'null'], enum: ['minggu', 'bulan'], description: 'minggu = 7 hari terakhir, bulan = bulan ini.' } },
        required: ['periode'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'laporan_bulanan',
      description: 'Laporan penjualan satu bulan untuk owner: omzet, jumlah invoice, rata-rata, dan produk terlaris. Bulan bisa format YYYY-MM atau nama bulan (mis. november 2026).',
      parameters: {
        type: 'object',
        properties: { bulan: { type: ['string', 'null'], description: 'Bulan laporan, mis. "2026-11" atau "November 2026".' } },
        required: ['bulan'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'hitung_kebutuhan_belanja',
      description: 'Hitung saran jumlah belanja untuk produk yang menipis/habis (opsional per kategori) memakai kecepatan penjualan 30 hari dan stok minimum. Hasilnya bisa ditampilkan sebagai draf rekomendasi yang harus disetujui owner; alat ini tidak membeli apa pun.',
      parameters: {
        type: 'object',
        properties: { kategori: { type: ['string', 'null'], description: 'Nama kategori (opsional), mis. Pupuk. Boleh dikirim sebagai null.' } },
      },
    },
  },
];

/* Laporan keuangan bulanan hanya untuk owner. */
function toolsFor(role) {
  return TOOL_DEFINITIONS.filter((t) => role === 'owner' || t.function.name !== 'laporan_bulanan');
}

const isOwner = (user) => user.role === 'owner';
const text = (value, max = 80) => String(value ?? '').trim().slice(0, max);
const int = (value, fallback, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
};
const num = (n) => Number(n || 0).toLocaleString('id-ID');
const statusOf = (p) => (p.stok <= 0 ? 'Habis' : p.stok < p.stok_minimum ? 'Menipis' : 'Tersedia');
const daysOfCover = (p, sold30) => (sold30 > 0 ? p.stok / (sold30 / 30) : null);
const coverText = (days, stock) => {
  if (stock <= 0) return 'sudah habis';
  if (days == null || !Number.isFinite(days)) return 'belum ada penjualan';
  return `±${Math.round(days)} hari`;
};
const round1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

async function loadPrefs(tokoId) {
  const row = await db.one('SELECT data FROM preferensi WHERE toko_id = ?', [tokoId]);
  return prefsFromRow(row);
}

async function resolveCategory(tokoId, name) {
  const q = text(name, 80);
  if (!q) return { category: null };
  const rows = await db.query('SELECT id, nama FROM kategori WHERE toko_id = ? ORDER BY id', [tokoId]);
  const lower = q.toLowerCase();
  const found = rows.find((c) => c.nama.toLowerCase() === lower)
    || rows.find((c) => c.nama.toLowerCase().includes(lower) || lower.includes(c.nama.toLowerCase()));
  if (!found) return { error: `Kategori "${q}" tidak ditemukan.`, available: rows.map((c) => c.nama) };
  return { category: found };
}

/* Jumlah terjual per produk dalam N hari terakhir (tanpa invoice yang dibatalkan). */
async function soldMap(tokoId, days, now = new Date()) {
  const from = dayKey(addDays(now, -(days - 1)));
  const to = dayKey(now);
  const rows = await db.query(
    `SELECT ii.produk_id AS productId, SUM(ii.qty) AS qty
     FROM invoice_item ii JOIN invoice i ON i.id = ii.invoice_id AND i.toko_id = ii.toko_id
     WHERE ii.toko_id = ? AND i.status <> 'Dibatalkan' AND DATE(i.tanggal) BETWEEN ? AND ?
     GROUP BY ii.produk_id`,
    [tokoId, from, to],
  );
  return new Map(rows.map((r) => [r.productId, Number(r.qty || 0)]));
}

/* Penjualan pada rentang tanggal (YYYY-MM-DD, inklusif). */
async function salesBetween(tokoId, from, to) {
  const summary = await db.one(
    `SELECT COUNT(*) AS jumlah_invoice, COALESCE(SUM(total), 0) AS omzet
     FROM invoice WHERE toko_id = ? AND status <> 'Dibatalkan' AND DATE(tanggal) BETWEEN ? AND ?`,
    [tokoId, from, to],
  );
  const totalItems = await db.one(
    `SELECT COALESCE(SUM(ii.qty), 0) AS qty
     FROM invoice_item ii JOIN invoice i ON i.id = ii.invoice_id AND i.toko_id = ii.toko_id
     WHERE ii.toko_id = ? AND i.status <> 'Dibatalkan' AND DATE(i.tanggal) BETWEEN ? AND ?`,
    [tokoId, from, to],
  );
  const products = await db.query(
    `SELECT ii.produk_id AS productId, MAX(ii.nama) AS nama, MAX(ii.satuan) AS satuan,
            SUM(ii.qty) AS qty, SUM(ii.qty * ii.harga) AS omzet
     FROM invoice_item ii JOIN invoice i ON i.id = ii.invoice_id AND i.toko_id = ii.toko_id
     WHERE ii.toko_id = ? AND i.status <> 'Dibatalkan' AND DATE(i.tanggal) BETWEEN ? AND ?
     GROUP BY ii.produk_id
     ORDER BY qty DESC, nama
     LIMIT 10`,
    [tokoId, from, to],
  );
  return {
    invoices: Number(summary?.jumlah_invoice || 0),
    revenue: Number(summary?.omzet || 0),
    itemsQty: Number(totalItems?.qty || 0),
    products: products.map((r) => ({
      productId: r.productId, name: r.nama, unit: r.satuan, qty: Number(r.qty || 0), revenue: Number(r.omzet || 0),
    })),
  };
}

/* --- 1. cari_produk --- */
async function cariProduk(user, args) {
  const q = text(args.kata_kunci, 80);
  if (!q) return { data: { error: 'kata_kunci wajib diisi.' }, block: null };
  const lower = q.toLowerCase();
  const rows = await db.query(
    `SELECT p.*, k.nama AS kategori_nama
     FROM produk p LEFT JOIN kategori k ON k.id = p.kategori_id AND k.toko_id = p.toko_id
     WHERE p.toko_id = ?
       AND (LOCATE(?, LOWER(p.nama)) > 0 OR LOCATE(?, LOWER(p.sku)) > 0
         OR LOCATE(?, LOWER(COALESCE(p.pemasok, ''))) > 0 OR LOCATE(?, LOWER(COALESCE(k.nama, ''))) > 0)
     ORDER BY p.nama LIMIT 8`,
    [user.toko.id, lower, lower, lower, lower],
  );
  const owner = isOwner(user);
  const products = rows.map((p) => {
    const item = {
      id: p.id, nama: p.nama, sku: p.sku, satuan: p.satuan, kategori: p.kategori_nama || null,
      pemasok: p.pemasok || null, stok: p.stok, stok_minimum: p.stok_minimum, status: statusOf(p), harga_jual: p.harga_jual,
    };
    if (owner) { item.harga_beli = p.harga_beli; item.margin = p.harga_jual - p.harga_beli; }
    return item;
  });
  const stepLabel = `Mencari produk "${q}"`;
  if (!products.length) {
    return {
      data: { pesan: `Tidak ada produk yang cocok dengan "${q}".`, produk: [] },
      block: { link: { label: 'Lihat Semua Produk', href: 'products.html' }, stepsLabel: stepLabel },
    };
  }
  return {
    data: { kata_kunci: q, jumlah: products.length, produk: products },
    block: {
      table: {
        title: `Hasil pencarian "${q}"`,
        head: ['Produk', 'Kategori', 'Stok', 'Status', 'Harga jual'],
        rows: rows.map((p) => [p.nama, p.kategori_nama || '-', `${num(p.stok)} ${p.satuan}`, statusOf(p), rupiahText(p.harga_jual)]),
      },
      link: { label: 'Lihat Produk', href: `products.html?q=${encodeURIComponent(q)}` },
      stepsLabel: stepLabel,
    },
  };
}

/* --- 2. stok_produk --- */
async function stokProduk(user, args) {
  const id = text(args.id, 40);
  const p = await db.one(
    `SELECT p.*, k.nama AS kategori_nama
     FROM produk p LEFT JOIN kategori k ON k.id = p.kategori_id AND k.toko_id = p.toko_id
     WHERE p.id = ? AND p.toko_id = ?`,
    [id, user.toko.id],
  );
  if (!p) {
    return { data: { error: 'Produk tidak ditemukan di toko ini. Gunakan cari_produk untuk mencari id produk.' }, block: null };
  }
  const prefs = await loadPrefs(user.toko.id);
  const map = await soldMap(user.toko.id, 30);
  const sold30 = map.get(p.id) || 0;
  const cover = daysOfCover(p, sold30);
  const suggested = suggestQty(p, sold30, prefs);
  const pending = await db.one(
    `SELECT a.id, a.judul FROM approval a JOIN approval_item i ON i.approval_id = a.id
     WHERE a.toko_id = ? AND a.status = 'Pending' AND a.jenis = 'purchase' AND i.produk_id = ? LIMIT 1`,
    [user.toko.id, p.id],
  );
  const owner = isOwner(user);
  const data = {
    id: p.id, nama: p.nama, sku: p.sku, satuan: p.satuan, kategori: p.kategori_nama || null, pemasok: p.pemasok || null,
    stok: p.stok, stok_minimum: p.stok_minimum, status: statusOf(p), harga_jual: p.harga_jual,
    terjual_30_hari: sold30, rata_rata_per_minggu: round1(sold30 / 30 * 7),
    perkiraan_habis_hari: round1(cover), saran_restock: suggested,
    rekomendasi_menunggu: pending ? { id: pending.id, judul: pending.judul } : null,
  };
  if (owner) { data.harga_beli = p.harga_beli; data.margin_satuan = p.harga_jual - p.harga_beli; }
  const stats = [[ 'Stok', `${num(p.stok)} ${p.satuan}` ], [ 'Status', statusOf(p) ]];
  if (owner) stats.push(['Harga beli', rupiahText(p.harga_beli)]);
  else stats.push(['Terjual 30 hari', `${num(sold30)} ${p.satuan}`]);
  return {
    data,
    block: {
      stats,
      link: { label: 'Lihat Detail Produk', href: `product-detail.html?id=${encodeURIComponent(p.id)}` },
      stepsLabel: `Mengecek stok ${p.nama}`,
    },
  };
}

/* --- 3. produk_menipis --- */
async function produkMenipis(user, args) {
  const prefs = await loadPrefs(user.toko.id);
  const cat = await resolveCategory(user.toko.id, args.kategori);
  if (cat.error) return { data: { error: cat.error, kategori_tersedia: cat.available }, block: null };
  const params = [user.toko.id];
  let catSql = '';
  if (cat.category) { catSql = ' AND p.kategori_id = ?'; params.push(cat.category.id); }
  const rows = await db.query(
    `SELECT p.*, k.nama AS kategori_nama
     FROM produk p LEFT JOIN kategori k ON k.id = p.kategori_id AND k.toko_id = p.toko_id
     WHERE p.toko_id = ? AND (p.stok <= 0 OR p.stok < p.stok_minimum)${catSql}
     ORDER BY p.nama`,
    params,
  );
  const map = await soldMap(user.toko.id, 30);
  const items = rows.map((p) => {
    const sold30 = map.get(p.id) || 0;
    const cover = daysOfCover(p, sold30);
    return { p, sold30, cover, suggested: suggestQty(p, sold30, prefs) };
  }).sort((a, b) => {
    const outA = a.p.stok <= 0 ? 0 : 1;
    const outB = b.p.stok <= 0 ? 0 : 1;
    if (outA !== outB) return outA - outB;
    return (a.cover ?? Infinity) - (b.cover ?? Infinity) || a.p.nama.localeCompare(b.p.nama);
  });
  const lowCount = items.filter((i) => i.p.stok > 0).length;
  const outCount = items.filter((i) => i.p.stok <= 0).length;
  const urgentCount = items.filter((i) => i.p.stok <= 0 || (i.cover != null && i.cover <= prefs.urgentDays)).length;
  const scope = cat.category ? `kategori ${cat.category.nama}` : 'semua kategori';
  const stepLabel = `Memeriksa produk menipis (${scope})`;
  const link = { label: 'Lihat Produk', href: `products.html?status=Menipis${cat.category ? `&category=${encodeURIComponent(cat.category.id)}` : ''}` };
  if (!items.length) {
    return {
      data: { kategori: cat.category?.nama || null, jumlah_menipis: 0, jumlah_habis: 0, jumlah_mendesak: 0, pesan: `Semua stok aman${cat.category ? ` di kategori ${cat.category.nama}` : ''}.` },
      block: { stats: [['Stok menipis', '0'], ['Stok habis', '0'], ['Mendesak', '0']], link: { label: 'Lihat Semua Produk', href: 'products.html' }, stepsLabel: stepLabel },
    };
  }
  return {
    data: {
      kategori: cat.category?.nama || null,
      jumlah_menipis: lowCount,
      jumlah_habis: outCount,
      jumlah_mendesak: urgentCount,
      produk: items.slice(0, 12).map(({ p, sold30, cover, suggested }) => ({
        id: p.id, nama: p.nama, satuan: p.satuan, stok: p.stok, stok_minimum: p.stok_minimum, status: statusOf(p),
        perkiraan_habis_hari: round1(cover), saran_restock: suggested,
      })),
    },
    block: {
      stats: [['Stok menipis', num(lowCount)], ['Stok habis', num(outCount)], ['Mendesak', num(urgentCount)]],
      table: {
        title: `Stok menipis dan habis${cat.category ? ` · ${cat.category.nama}` : ''}`,
        head: ['Produk', 'Stok', 'Minimum', 'Perkiraan habis'],
        rows: items.slice(0, 8).map(({ p, cover }) => [p.nama, `${num(p.stok)} ${p.satuan}`, `${num(p.stok_minimum)} ${p.satuan}`, coverText(cover, p.stok)]),
      },
      link,
      stepsLabel: stepLabel,
    },
  };
}

/* --- 4. ringkasan_penjualan --- */
async function ringkasanPenjualan(user, args) {
  const hari = int(args.hari, 7, 1, 90);
  const now = new Date();
  const to = dayKey(now);
  const from = dayKey(addDays(now, -(hari - 1)));
  const agg = await salesBetween(user.toko.id, from, to);
  const owner = isOwner(user);
  const top = agg.products.slice(0, 5);
  const data = {
    periode: { hari, dari: from, sampai: to },
    jumlah_invoice: agg.invoices,
    total_item_terjual: agg.itemsQty,
    ...(owner ? { omzet: agg.revenue, rata_rata_per_invoice: agg.invoices ? Math.round(agg.revenue / agg.invoices) : 0 } : {}),
    produk_terlaris: top.map((r) => ({ nama: r.name, satuan: r.unit, terjual: r.qty, ...(owner ? { omzet: r.revenue } : {}) })),
  };
  if (!agg.invoices) data.pesan = 'Belum ada penjualan pada periode ini.';
  const block = {
    stats: owner
      ? [['Omzet', rupiahText(agg.revenue)], ['Invoice', num(agg.invoices)], ['Item terjual', num(agg.itemsQty)]]
      : [['Periode', `${hari} hari`], ['Invoice', num(agg.invoices)], ['Item terjual', num(agg.itemsQty)]],
    link: owner ? { label: 'Lihat Riwayat Penjualan', href: 'sales-history.html' } : { label: 'Lihat Invoice', href: 'invoices.html' },
    stepsLabel: `Mengambil ringkasan penjualan ${hari} hari terakhir`,
  };
  if (top.length) {
    block.table = {
      title: `Produk terlaris ${hari} hari terakhir`,
      head: owner ? ['Produk', 'Terjual', 'Omzet'] : ['Produk', 'Terjual'],
      rows: top.map((r) => (owner ? [r.name, `${num(r.qty)} ${r.unit}`, rupiahText(r.revenue)] : [r.name, `${num(r.qty)} ${r.unit}`])),
    };
  }
  return { data, block };
}

/* --- 5. produk_terlaris --- */
async function produkTerlaris(user, args) {
  const periode = String(args.periode || 'minggu').toLowerCase() === 'bulan' ? 'bulan' : 'minggu';
  const now = new Date();
  const to = dayKey(now);
  const from = periode === 'bulan' ? dayKey(new Date(now.getFullYear(), now.getMonth(), 1)) : dayKey(addDays(now, -6));
  const label = periode === 'bulan' ? 'bulan ini' : '7 hari terakhir';
  const agg = await salesBetween(user.toko.id, from, to);
  const owner = isOwner(user);
  const top = agg.products.slice(0, 5);
  const data = {
    periode, label, dari: from, sampai: to,
    produk_terlaris: top.map((r) => ({ nama: r.name, satuan: r.unit, terjual: r.qty, ...(owner ? { omzet: r.revenue } : {}) })),
  };
  if (!top.length) data.pesan = `Belum ada penjualan pada ${label}.`;
  const block = {
    link: { label: 'Lihat Produk', href: 'products.html' },
    stepsLabel: `Mengambil produk terlaris ${label}`,
  };
  if (top.length) {
    block.table = {
      title: `5 produk terlaris ${label}`,
      head: owner ? ['Produk', 'Terjual', 'Omzet'] : ['Produk', 'Terjual'],
      rows: top.map((r) => (owner ? [r.name, `${num(r.qty)} ${r.unit}`, rupiahText(r.revenue)] : [r.name, `${num(r.qty)} ${r.unit}`])),
    };
    block.bars = {
      title: `Jumlah terjual ${label} (${from} s.d. ${to})`,
      items: top.map((r) => [r.name, r.qty]),
    };
  }
  return { data, block };
}

/* --- 6. laporan_bulanan (owner saja) --- */
function parseMonth(input, now) {
  const raw = text(input, 40).toLowerCase();
  const ymd = raw.match(/^(\d{4})-(\d{1,2})$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) return { month: `${year}-${String(month).padStart(2, '0')}`, year, monthIndex: month - 1 };
    return null;
  }
  const idx = MONTHS.findIndex((name) => new RegExp(`\\b${name}\\b`).test(raw));
  if (idx >= 0) {
    const yMatch = raw.match(/\b(20\d{2})\b/);
    let year = yMatch ? Number(yMatch[1]) : now.getFullYear();
    if (!yMatch && idx > now.getMonth()) year -= 1;
    return { month: `${year}-${String(idx + 1).padStart(2, '0')}`, year, monthIndex: idx };
  }
  if (/bulan lalu/.test(raw)) {
    const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return { month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, year: d.getFullYear(), monthIndex: d.getMonth() };
  }
  if (/bulan ini/.test(raw)) {
    return { month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`, year: now.getFullYear(), monthIndex: now.getMonth() };
  }
  return null;
}

async function laporanBulanan(user, args) {
  if (!isOwner(user)) return { data: { error: 'Laporan keuangan bulanan hanya dapat diakses owner.' }, block: null };
  const now = new Date();
  const parsed = parseMonth(args.bulan, now);
  if (!parsed) {
    return {
      data: { error: 'Format bulan tidak dikenali. Gunakan YYYY-MM (mis. 2026-11) atau nama bulan (mis. november 2026).' },
      block: null,
    };
  }
  const label = `${MONTH_NAMES[parsed.monthIndex]} ${parsed.year}`;
  const lastDay = new Date(parsed.year, parsed.monthIndex + 1, 0).getDate();
  const from = `${parsed.month}-01`;
  const to = `${parsed.month}-${String(lastDay).padStart(2, '0')}`;
  const agg = await salesBetween(user.toko.id, from, to);
  const stepLabel = `Menyusun laporan penjualan ${label}`;

  if (!agg.invoices) {
    const summary = await db.one('SELECT omzet FROM penjualan_bulanan WHERE toko_id = ? AND bulan = ?', [user.toko.id, parsed.month]);
    if (summary && summary.omzet != null) {
      return {
        data: {
          bulan: label, omzet: Number(summary.omzet), jumlah_invoice: 0,
          catatan: 'Rincian invoice bulan ini tidak tersedia di database; angka berasal dari ringkasan penjualan bulanan.',
        },
        block: {
          stats: [['Omzet', rupiahText(Number(summary.omzet))], ['Bulan', label]],
          link: { label: 'Lihat Riwayat Penjualan', href: 'sales-history.html' },
          stepsLabel: stepLabel,
        },
      };
    }
    return {
      data: { bulan: label, jumlah_invoice: 0, omzet: 0, pesan: `Belum ada data penjualan untuk ${label}.` },
      block: { stats: [['Omzet', rupiahText(0)], ['Invoice', '0'], ['Bulan', label]], link: { label: 'Lihat Riwayat Penjualan', href: 'sales-history.html' }, stepsLabel: stepLabel },
    };
  }

  const top = agg.products.slice(0, 5);
  const average = Math.round(agg.revenue / agg.invoices);
  return {
    data: {
      bulan: label, dari: from, sampai: to, jumlah_invoice: agg.invoices, omzet: agg.revenue,
      rata_rata_per_invoice: average, total_item_terjual: agg.itemsQty,
      produk_terlaris: top.map((r) => ({ nama: r.name, satuan: r.unit, terjual: r.qty, omzet: r.revenue })),
    },
    block: {
      stats: [['Omzet', rupiahText(agg.revenue)], ['Invoice', num(agg.invoices)], ['Rata-rata', rupiahText(average)]],
      table: {
        title: `Produk terlaris ${label}`,
        head: ['Produk', 'Terjual', 'Omzet'],
        rows: top.map((r) => [r.name, `${num(r.qty)} ${r.unit}`, rupiahText(r.revenue)]),
      },
      link: { label: 'Lihat Riwayat Penjualan', href: 'sales-history.html' },
      stepsLabel: stepLabel,
    },
  };
}

/* --- 7. hitung_kebutuhan_belanja (kode biasa, tanpa LLM) --- */
async function hitungKebutuhanBelanja(user, args) {
  const prefs = await loadPrefs(user.toko.id);
  const cat = await resolveCategory(user.toko.id, args.kategori);
  if (cat.error) return { data: { error: cat.error, kategori_tersedia: cat.available }, block: null };
  const params = [user.toko.id];
  let catSql = '';
  if (cat.category) { catSql = ' AND p.kategori_id = ?'; params.push(cat.category.id); }
  const rows = await db.query(
    `SELECT p.*, k.nama AS kategori_nama
     FROM produk p LEFT JOIN kategori k ON k.id = p.kategori_id AND k.toko_id = p.toko_id
     WHERE p.toko_id = ? AND (p.stok <= 0 OR p.stok < p.stok_minimum)${catSql}
     ORDER BY p.nama`,
    params,
  );
  const map = await soldMap(user.toko.id, 30);
  const pendingRows = await db.query(
    `SELECT i.produk_id AS productId, a.id AS approvalId, a.judul AS judul
     FROM approval a JOIN approval_item i ON i.approval_id = a.id
     WHERE a.toko_id = ? AND a.status = 'Pending' AND a.jenis = 'purchase'`,
    [user.toko.id],
  );
  const pendingBy = new Map(pendingRows.map((r) => [r.productId, { id: r.approvalId, judul: r.judul }]));
  const owner = isOwner(user);

  const all = rows.map((p) => {
    const sold30 = map.get(p.id) || 0;
    const cover = daysOfCover(p, sold30);
    const qty = suggestQty(p, sold30, prefs);
    const perWeek = Math.round(sold30 / 30 * 7);
    const reasoning = `Stok ${p.stok} ${p.satuan}, minimum ${p.stok_minimum} ${p.satuan}. Terjual ±${perWeek} ${p.satuan}/minggu, perkiraan habis ${coverText(cover, p.stok)}.`;
    return {
      productId: p.id, name: p.nama, unit: p.satuan, currentStock: p.stok, minStock: p.stok_minimum,
      recommendedQty: qty, sold30, perWeek, daysOfCover: round1(cover), reasoning,
      pendingApproval: pendingBy.get(p.id) || null, unitCost: owner ? p.harga_beli : undefined,
    };
  }).sort((a, b) => {
    const outA = a.currentStock <= 0 ? 0 : 1;
    const outB = b.currentStock <= 0 ? 0 : 1;
    if (outA !== outB) return outA - outB;
    return (a.daysOfCover ?? Infinity) - (b.daysOfCover ?? Infinity) || a.name.localeCompare(b.name);
  });
  const urgentCount = all.filter((i) => i.currentStock <= 0 || (i.daysOfCover != null && i.daysOfCover <= prefs.urgentDays)).length;
  const items = all.slice(0, 10);
  const scope = cat.category ? `kategori ${cat.category.nama}` : '';
  const stepLabel = `Menghitung kebutuhan belanja${scope ? ` ${scope}` : ''}`;

  if (!items.length) {
    return {
      data: { kategori: cat.category?.nama || null, jumlah: 0, pesan: `Tidak ada produk yang perlu diisi stoknya${scope ? ` di ${scope}` : ''}.` },
      block: { stats: [['Perlu diisi', '0'], ['Mendesak', '0']], stepsLabel: stepLabel },
    };
  }

  const cost = owner ? items.reduce((sum, i) => sum + i.recommendedQty * (i.unitCost || 0), 0) : 0;
  const recItems = items.map((i) => ({
    productId: i.productId, name: i.name, unit: i.unit, currentStock: i.currentStock, recommendedQty: i.recommendedQty,
    ...(owner ? { unitCost: i.unitCost } : {}), reasoning: i.reasoning,
  }));
  const data = {
    kategori: cat.category?.nama || null,
    jumlah: items.length,
    jumlah_mendesak: urgentCount,
    ...(owner ? { estimasi_biaya: cost } : {}),
    items: items.map((i) => ({
      id: i.productId, nama: i.name, satuan: i.unit, stok: i.currentStock, minimum: i.minStock,
      saran_beli: i.recommendedQty, terjual_30_hari: i.sold30, perkiraan_habis_hari: i.daysOfCover,
      sudah_menunggu_persetujuan: !!i.pendingApproval,
    })),
    catatan: 'Saran beli hanya draf. Pembelian/pesanan baru dibuat setelah owner menyetujui.',
  };
  const stats = [['Perlu diisi', num(items.length)], ['Mendesak', num(urgentCount)]];
  if (owner) stats.push(['Estimasi biaya', rupiahText(cost)]);
  const bars = items.slice(0, 8).map((i) => [i.name, i.perWeek]);
  return {
    data,
    block: {
      stats,
      table: {
        title: 'Rekomendasi Pembelian',
        head: ['Produk', 'Stok', 'Saran', 'Perkiraan habis'],
        rows: items.map((i) => [i.name, `${num(i.currentStock)} ${i.unit}`, `${num(i.recommendedQty)} ${i.unit}`, coverText(i.daysOfCover, i.currentStock)]),
      },
      ...(bars.some(([, v]) => v > 0) ? { bars: { title: 'Rata-rata terjual per minggu (30 hari terakhir)', items: bars } } : {}),
      recommendation: {
        items: recItems,
        explanation: 'Jumlah saran memperhitungkan kecepatan penjualan 30 hari terakhir dan stok minimum.',
      },
      stepsLabel: stepLabel,
    },
  };
}

const HANDLERS = {
  cari_produk: cariProduk,
  stok_produk: stokProduk,
  produk_menipis: produkMenipis,
  ringkasan_penjualan: ringkasanPenjualan,
  produk_terlaris: produkTerlaris,
  laporan_bulanan: laporanBulanan,
  hitung_kebutuhan_belanja: hitungKebutuhanBelanja,
};

async function executeTool(user, name, args) {
  const handler = HANDLERS[name];
  if (!handler) return { data: { error: `Alat "${name}" tidak dikenal.` }, block: null };
  return handler(user, args && typeof args === 'object' ? args : {});
}

module.exports = { toolsFor, executeTool, TOOL_STEPS };
