/* Data contoh. Deterministik: hasil reset selalu sama.
   Angka turunan (total stok, terlaris, pendapatan) TIDAK disimpan, tetapi dihitung di storage.js. */
window.NADI = window.NADI || {};

NADI.seed = () => {
  const categories = ['Beras', 'Pupuk', 'Benih', 'Palawija', 'Sayuran', 'Olahan', 'Alat Tani']
    .map((name, i) => ({ id: `CAT-${i + 1}`, name, icon: ['wheat', 'sprout', 'leaf', 'bean', 'carrot', 'package', 'shovel'][i] }));

  const suppliers = {
    Beras: 'UD Padi Makmur', Pupuk: 'PT Tani Subur', Benih: 'CV Benih Nusantara', Palawija: 'UD Panen Raya',
    Sayuran: 'Koperasi Tani Sejahtera', Olahan: 'CV Olahan Desa', 'Alat Tani': 'Toko Logam Jaya',
  };

  /* [nama, SKU, satuan, harga beli, harga jual, stok, stok minimum] */
  const raw = {
    Beras: [
      ['Beras Pandan Wangi 5 kg', 'BRS-001', 'sak', 62000, 72000, 240, 50],
      ['Beras IR64 5 kg', 'BRS-002', 'sak', 54000, 63000, 90, 30],
      ['Beras Rojolele 5 kg', 'BRS-003', 'sak', 64000, 75000, 60, 20],
      ['Beras Merah 1 kg', 'BRS-004', 'kg', 18000, 23000, 45, 15],
      ['Beras Hitam 1 kg', 'BRS-005', 'kg', 25000, 32000, 30, 10],
      ['Beras Ketan Putih 1 kg', 'BRS-006', 'kg', 15000, 19000, 40, 15],
      ['Beras Organik 2 kg', 'BRS-007', 'sak', 38000, 47000, 35, 10],
      ['Beras Medium 10 kg', 'BRS-008', 'sak', 105000, 120000, 55, 20],
    ],
    Pupuk: [
      ['Pupuk NPK 1 kg', 'PPK-016', 'kg', 16500, 21000, 8, 30],
      ['Pupuk Urea 1 kg', 'PPK-001', 'kg', 9000, 12000, 120, 40],
      ['Pupuk ZA 1 kg', 'PPK-002', 'kg', 8000, 11000, 70, 25],
      ['Pupuk SP-36 1 kg', 'PPK-003', 'kg', 10000, 13500, 65, 25],
      ['Pupuk KCl 1 kg', 'PPK-004', 'kg', 14000, 18000, 50, 20],
      ['Pupuk Organik Granul 5 kg', 'PPK-005', 'pak', 22000, 29000, 48, 15],
      ['Pupuk Kompos 5 kg', 'PPK-006', 'pak', 15000, 21000, 52, 15],
      ['Pupuk Kandang 10 kg', 'PPK-007', 'sak', 18000, 26000, 44, 15],
      ['Pupuk Cair Organik 1 L', 'PPK-008', 'botol', 28000, 37000, 33, 10],
      ['Dolomit 5 kg', 'PPK-009', 'pak', 9000, 13000, 40, 12],
      ['Pupuk Daun 500 g', 'PPK-010', 'pak', 19000, 26000, 36, 10],
    ],
    Benih: [
      ['Benih Cabai Rawit 10 g', 'BNH-021', 'pak', 22000, 32000, 5, 25],
      ['Benih Tomat 10 g', 'BNH-002', 'pak', 14000, 21000, 14, 20],
      ['Benih Padi Ciherang 5 kg', 'BNH-003', 'sak', 55000, 68000, 42, 15],
      ['Benih Jagung Hibrida 1 kg', 'BNH-004', 'pak', 75000, 95000, 38, 12],
      ['Benih Kangkung 100 g', 'BNH-005', 'pak', 8000, 12000, 75, 20],
      ['Benih Bayam 25 g', 'BNH-006', 'pak', 7000, 11000, 68, 20],
      ['Benih Terong 10 g', 'BNH-007', 'pak', 12000, 18000, 40, 12],
      ['Benih Mentimun 10 g', 'BNH-008', 'pak', 15000, 22000, 46, 12],
      ['Benih Sawi 25 g', 'BNH-009', 'pak', 9000, 14000, 58, 15],
    ],
    Palawija: [
      ['Jagung Pipil 1 kg', 'PLW-001', 'kg', 6200, 8000, 320, 80],
      ['Kedelai Lokal 1 kg', 'PLW-002', 'kg', 11000, 14000, 50, 20],
      ['Kacang Tanah 1 kg', 'PLW-003', 'kg', 24000, 30000, 46, 15],
      ['Kacang Hijau 1 kg', 'PLW-004', 'kg', 20000, 26000, 54, 15],
      ['Ubi Jalar 1 kg', 'PLW-005', 'kg', 6000, 9000, 62, 20],
      ['Singkong 1 kg', 'PLW-006', 'kg', 4000, 6000, 70, 20],
    ],
    Sayuran: [
      ['Bawang Merah 1 kg', 'BWM-002', 'kg', 28000, 36000, 12, 40],
      ['Bawang Putih 1 kg', 'SYR-001', 'kg', 30000, 38000, 22, 30],
      ['Cabai Merah 1 kg', 'SYR-002', 'kg', 35000, 45000, 28, 25],
      ['Kentang 1 kg', 'SYR-003', 'kg', 13000, 17000, 48, 15],
      ['Wortel 1 kg', 'SYR-004', 'kg', 9000, 13000, 40, 12],
      ['Tomat Segar 1 kg', 'SYR-005', 'kg', 8000, 12000, 34, 12],
      ['Kubis 1 kg', 'SYR-006', 'kg', 6000, 9000, 30, 10],
    ],
    Olahan: [
      ['Gula Aren 500 g', 'OLH-001', 'pak', 18000, 24000, 0, 20],
      ['Kopi Arabika Gayo 250 g', 'OLH-002', 'pak', 52000, 70000, 86, 20],
      ['Tepung Beras 500 g', 'OLH-003', 'pak', 7000, 10000, 55, 15],
      ['Tepung Mocaf 500 g', 'OLH-004', 'pak', 9000, 13000, 32, 10],
      ['Keripik Singkong 250 g', 'OLH-005', 'pak', 10000, 15000, 29, 10],
    ],
    'Alat Tani': [
      ['Sprayer Elektrik 16 L', 'ALT-001', 'unit', 320000, 395000, 9, 4],
      ['Cangkul Baja', 'ALT-002', 'unit', 55000, 75000, 16, 5],
    ],
  };

  const products = [];
  categories.forEach((c) => raw[c.name].forEach(([name, sku, unit, buyPrice, sellPrice, stock, minStock]) => {
    products.push({
      id: `PRD-${sku}`, name, sku, unit, buyPrice, sellPrice, stock, minStock, categoryId: c.id,
      supplier: suppliers[c.name], image: '', description: `${name} untuk kebutuhan usaha tani.`,
    });
  }));
  /* Seimbangkan total stok contoh menjadi 2.430 unit (sesuai mockup).
     Hanya produk non-kunci dengan stok aman yang disesuaikan. */
  const keep = ['BRS-001', 'PLW-001', 'PLW-002', 'OLH-002'];
  const flexible = products.filter((p) => !keep.includes(p.sku) && p.stock >= p.minStock);
  let diff = 2430 - products.reduce((s, p) => s + p.stock, 0);
  for (let i = 0, idle = 0; diff !== 0 && idle < flexible.length; i = (i + 1) % flexible.length) {
    const p = flexible[i];
    if (diff < 0 && p.stock <= p.minStock) { idle++; continue; }
    p.stock += Math.sign(diff); diff -= Math.sign(diff); idle = 0;
  }

  const P = Object.fromEntries(products.map((p) => [p.sku, p]));
  const pad = NADI.utils.pad;
  let state = 2026;
  const rnd = () => ((state = (state * 16807) % 2147483647) / 2147483647);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const line = (sku, qty) => ({ productId: P[sku].id, name: P[sku].name, unit: P[sku].unit, qty, price: P[sku].sellPrice });
  const sum = (items) => items.reduce((s, l) => s + l.qty * l.price, 0);

  /* Penjualan terjadwal untuk produk kunci: { 'MM-DD': [[sku, qty, nomorUrutInvoice?]] } */
  const plan = {};
  const sell = (day, sku, qty, seq) => (plan[day] = plan[day] || []).push([sku, qty, seq]);
  const anchors = { '12-13': [8], '12-12': [7], '12-10': [3], '12-05': [2] };
  sell('12-13', 'PLW-001', 25, 8); sell('12-13', 'BRS-001', 10, 8); sell('12-13', 'OLH-002', 4, 8);
  sell('12-12', 'BNH-021', 6, 7); sell('12-05', 'BNH-021', 9, 2); sell('12-10', 'OLH-001', 8, 3);
  [['11-14', 2], ['11-17', 4], ['11-20', 6], ['11-24', 5], ['11-27', 6]].forEach(([d, q]) => sell(d, 'BNH-021', q));
  [['11-04', 3], ['11-07', 4], ['11-10', 4], ['11-12', 4]].forEach(([d, q]) => sell(d, 'BNH-021', q));
  [['11-16', 10], ['11-21', 14], ['11-26', 12], ['12-02', 12], ['12-09', 12]].forEach(([d, q]) => sell(d, 'PPK-016', q));
  [['11-15', 15], ['11-19', 16], ['11-25', 14], ['12-01', 14], ['12-08', 18]].forEach(([d, q]) => sell(d, 'BWM-002', q));
  /* Beras Pandan Wangi: tepat 186 sak pada 1-13 Des (10 sudah ada di invoice 008). */
  for (let d = 1; d <= 12; d++) sell(`12-${pad(d)}`, 'BRS-001', d <= 8 ? 15 : 14);

  /* Riwayat sebelum pertengahan November agar tren produk kunci wajar. */
  for (let d = 1; d <= 31; d++) sell(`10-${pad(d)}`, 'BRS-001', 8);
  for (let d = 1; d <= 30; d++) sell(`11-${pad(d)}`, 'BRS-001', 10);
  [['10-17', 5], ['10-21', 5], ['10-25', 4], ['10-29', 6]].forEach(([d, q]) => sell(d, 'BNH-021', q));
  ['10-05', '10-12', '10-18', '10-22', '10-26', '10-30', '11-02', '11-09'].forEach((d) => { sell(d, 'PPK-016', 12); sell(d, 'BWM-002', 14); });
  [['10-08', 6], ['10-19', 8], ['11-06', 6], ['11-18', 8], ['12-03', 4]].forEach(([d, q]) => sell(d, 'OLH-001', q));

  const reserved = ['BNH-021', 'PPK-016', 'BWM-002', 'BRS-001', 'OLH-001', 'PLW-002'];
  const pool = products.filter((p) => !reserved.includes(p.sku) && p.buyPrice < 100000 && p.stock > 0).map((p) => p.sku);
  const cheapest = pool.reduce((a, b) => (P[b].sellPrice < P[a].sellPrice ? b : a));
  const customers = ['Pak Slamet', 'Bu Sari', 'Toko Tani Jaya', 'Kelompok Tani Makmur', 'Pak Wayan', 'Bu Ningsih', 'Pelanggan Umum'];
  const methods = ['Tunai', 'Tunai', 'Transfer', 'QRIS'];

  const invoices = [];
  /* Membuat invoice satu hari dengan jumlah dan total pendapatan yang tepat. */
  function makeDay(month, day, count, total) {
    const key = `${pad(month)}-${pad(day)}`;
    const planned = plan[key] || [];
    const slots = Array.from({ length: count }, () => []);
    const fixed = anchors[key] || [];
    planned.forEach(([sku, qty, seq]) => {
      let i = seq ? seq - 1 : Math.floor(rnd() * count);
      while (!seq && fixed.includes(i + 1)) i = (i + 1) % count;
      slots[i].push(line(sku, qty));
    });
    const open = slots.map((_, i) => i).filter((i) => !fixed.includes(i + 1));
    open.forEach((i) => { if (!slots[i].length) slots[i].push(line(pick(pool), 1)); });
    let rest = total - slots.reduce((s, l) => s + sum(l), 0);
    for (let guard = 0; rest > 0 && guard < 5000; guard++) {
      /* Dekati target tanpa melewatinya; sisa terakhir ditutup produk termurah. */
      const fits = pool.filter((k) => P[k].sellPrice <= rest);
      const sku = fits.length ? pick(fits) : cheapest;
      const i = pick(open);
      const qty = Math.max(1, Math.min(1 + Math.floor(rnd() * 3), Math.floor(rest / P[sku].sellPrice)));
      const found = slots[i].find((l) => l.productId === P[sku].id);
      if (found) found.qty += qty; else slots[i].push(line(sku, qty));
      rest -= qty * P[sku].sellPrice;
    }
    const last = open.reduce((best, i) => (sum(slots[i]) > sum(slots[best]) ? i : best), open[0]);
    slots.forEach((items, i) => {
      const seq = i + 1;
      const subtotal = sum(items);
      const discount = i === last ? Math.max(0, -rest) : 0; /* selisih menjadi diskon */
      const minutes = 8 * 60 + Math.round((i / Math.max(1, count - 1)) * 750);
      const stamp = `2026-${key}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`;
      const number = `INV-2026-${pad(month)}${pad(day)}-${String(seq).padStart(3, '0')}`;
      invoices.push({
        id: number, number, date: stamp, customer: pick(customers), items, subtotal, discount,
        total: subtotal - discount, paymentMethod: pick(methods), status: 'Lunas',
      });
    });
  }
  /* Bagi total periode ke hari-hari (dibulatkan ribuan). */
  function makePeriod(month, from, to, orders, revenue) {
    const days = to - from + 1;
    let o = orders, r = revenue;
    for (let d = from; d <= to; d++) {
      const left = to - d + 1;
      const count = left === 1 ? o : Math.max(8, Math.round(orders / days));
      /* Variasi harian agar grafik wajar; hari terakhir menutup selisih sehingga total tetap tepat. */
      const weight = [0.86, 1.04, 0.93, 1.12, 0.97, 1.15, 0.9][d % 7];
      const amount = left === 1 ? r : Math.round(revenue / days * weight / 1000) * 1000;
      makeDay(month, d, count, amount);
      o -= count; r -= amount;
    }
  }
  makePeriod(10, 1, 31, 262, 51000000);
  makePeriod(11, 1, 13, 118, 24000000);
  makePeriod(11, 14, 30, 152, 30000000);
  makePeriod(12, 1, 11, 110, 46750000 - 3450000 - 3080000);
  makeDay(12, 12, 10, 3080000);
  makeDay(12, 13, 8, 3450000);

  /* Pergerakan stok dihitung mundur dari stok saat ini sehingga selalu cocok. */
  const stockMovements = [];
  const since = '2026-11-14';
  products.forEach((p) => {
    const sales = [];
    invoices.forEach((inv) => inv.items.forEach((l) => {
      if (l.productId === p.id && inv.date >= since) sales.push({ date: inv.date, qty: -l.qty, type: 'Penjualan', ref: inv.number });
    }));
    if (p.sku === 'BNH-021') sales.push({ date: '2026-11-28T07:30:00', qty: 15, type: 'Pembelian', ref: p.supplier });
    if (p.sku === 'PLW-002') sales.push({ date: '2026-12-11T16:20:00', qty: 50, type: 'Pembelian', ref: 'Produk baru' });
    sales.sort((a, b) => b.date.localeCompare(a.date));
    let after = p.stock;
    sales.forEach((m) => {
      const before = after - m.qty;
      stockMovements.push({ id: `MOV-${p.sku}-${stockMovements.length}`, productId: p.id, date: m.date, type: m.type, qty: m.qty, previousStock: before, newStock: after, reference: m.ref });
      after = before;
    });
  });
  stockMovements.sort((a, b) => b.date.localeCompare(a.date));

  const item = (sku, qty, reason) => ({ productId: P[sku].id, name: P[sku].name, unit: P[sku].unit, currentStock: P[sku].stock, recommendedQty: qty, unitCost: P[sku].buyPrice, reasoning: reason });
  const approvals = [
    {
      id: 'APR-003', title: 'Restock 3 produk mendesak', createdAt: '2026-12-13T20:40:00', status: 'Pending',
      explanation: 'Ketiga produk diperkirakan habis dalam 5 hari. Jumlah saran mencakup sekitar 3–6 minggu penjualan.',
      items: [
        item('BNH-021', 50, 'Terjual ±9 pak/minggu, stok habis dalam ±4 hari.'),
        item('PPK-016', 60, 'Terjual ±14 kg/minggu, stok habis dalam ±4 hari.'),
        item('BWM-002', 40, 'Terjual ±18 kg/minggu, stok habis dalam ±5 hari.'),
      ],
    },
    { id: 'APR-002', title: 'Restock Jagung Pipil 200 kg', createdAt: '2026-12-06T09:15:00', status: 'Approved', decidedAt: '2026-12-06T10:02:00', decidedBy: 'Budi Santoso', explanation: 'Permintaan jagung stabil.', items: [{ ...item('PLW-001', 200, 'Menjaga stok untuk permintaan bulanan.'), currentStock: 90 }] },
    { id: 'APR-001', title: 'Restock Gula Aren 40 pak', createdAt: '2026-11-28T11:30:00', status: 'Rejected', decidedAt: '2026-11-28T13:00:00', decidedBy: 'Budi Santoso', rejectReason: 'Menunggu harga pemasok turun.', explanation: 'Stok gula aren mulai menipis.', items: [{ ...item('OLH-001', 40, 'Stok di bawah minimum.'), currentStock: 12 }] },
  ];

  /* Ringkasan bulanan: omzet Jan-Sep (tanpa invoice rinci) dan potret status stok. */
  const rev = [28, 31, 35, 33, 38, 42, 40, 45, 47];
  const ok = [35, 36, 38, 37, 39, 40, 41, 40, 42, 43, 43], low = [3, 4, 2, 5, 4, 3, 4, 6, 4, 3, 4], out = [1, 0, 1, 2, 1, 0, 1, 1, 2, 1, 0];
  const sales = ok.map((available, i) => ({ month: `2026-${pad(i + 1)}`, revenue: rev[i] ? rev[i] * 1000000 : null, available, low: low[i], out: out[i] }));

  return {
    users: [
      { id: 'USR-1', name: 'Budi Santoso', email: 'budi@tanimakmur.id', role: 'owner', status: 'active' },
      { id: 'USR-2', name: 'Sari Wulandari', email: 'sari@tanimakmur.id', role: 'employee', status: 'active' },
      { id: 'USR-3', name: 'Agus Pratama', email: 'agus@tanimakmur.id', role: 'employee', status: 'pending' },
    ],
    business: { code: 'TANI-7K4M2Q', name: 'Toko Tani Makmur', owner: 'Budi Santoso', phone: '0812-3456-7890', address: 'Jl. Raya Pertanian No. 12, Sleman, DIY' },
    products, categories, invoices, sales, stockMovements, approvals,
    notifications: [
      { id: 'NTF-1', title: 'Rekomendasi AI menunggu persetujuan', body: 'Restock 3 produk mendesak', date: '2026-12-13T20:40:00', read: false },
      { id: 'NTF-3', title: 'Permintaan bergabung: Agus Pratama', body: 'Menunggu persetujuan Anda di Pengaturan > Tim.', date: '2026-12-15T08:00:00', read: false, forRole: 'owner' },
      { id: 'NTF-2', title: 'Stok habis: Gula Aren 500 g', body: 'Stok mencapai 0 pada 10 Des.', date: '2026-12-10T15:00:00', read: false },
    ],
    activities: [
      { id: 'ACT-1', type: 'sale', title: 'Penjualan baru · INV-2026-1213-008', detail: 'Rp 1.200.000', date: '2026-12-13T20:30:00' },
      { id: 'ACT-2', type: 'stock', title: 'Stok diperbarui · Jagung Pipil', detail: '345 → 320 unit', date: '2026-12-13T20:30:00' },
      { id: 'ACT-3', type: 'ai', title: 'Rekomendasi AI menunggu persetujuan', detail: '3 produk', date: '2026-12-13T19:40:00' },
      { id: 'ACT-4', type: 'product', title: 'Produk ditambahkan · Kedelai Lokal', detail: 'Stok awal 50 kg', date: '2026-12-11T16:20:00' },
    ],
    chatHistory: [
      ['CHT-1', 'Cek stok dan restock', 'Periksa stok toko saya dan cari produk yang harus dibeli kembali.', '2026-12-13T20:40:00'],
      ['CHT-2', 'Produk terlaris minggu ini', 'Apa produk terlaris minggu ini?', '2026-12-12T09:10:00'],
      ['CHT-3', 'Laporan penjualan November', 'Buat laporan penjualan November.', '2026-12-01T08:30:00'],
      ['CHT-4', 'Rekomendasi pupuk', 'Beri rekomendasi pupuk yang perlu dibeli.', '2026-11-27T14:00:00'],
    ].map(([id, title, text, date]) => ({ id, title, updatedAt: date, messages: [{ role: 'user', text, date }], seeded: true, userId: 'USR-1' })),
  };
};
