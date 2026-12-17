/* Layanan AI SIMULASI (berbasis kata kunci, tanpa API). Membaca data toko dan menyusun jawaban.
   Untuk memakai AI asli, ganti isi respond() dengan panggilan ke server Anda dan kembalikan bentuk yang sama:
   { text, stats:[[label,nilai]], table:{title,head,rows}, bars:{title,items:[[label,nilai]]}, recommendation:{items,explanation}, link:{label,href}, steps:[...] } */
window.NADI = window.NADI || {};

NADI.ai = (() => {
  const { rupiah, number, now, toISO, dayKey } = NADI.utils;
  const db = NADI.db, S = NADI.stats;
  const MONTHS = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];
  const title = (w) => w[0].toUpperCase() + w.slice(1);
  const byCover = (a, b) => S.daysOfCover(a) - S.daysOfCover(b);
  const coverText = (p) => (p.stock === 0 ? 'habis' : Number.isFinite(S.daysOfCover(p)) ? `±${Math.round(S.daysOfCover(p))} hari` : '-');

  const isOwner = () => NADI.auth.isOwner();
  const SUGGESTIONS_OWNER = [
    'Analisis kondisi bisnis saya hari ini.',
    'Periksa produk dengan stok rendah.',
    'Apa produk terlaris minggu ini?',
    'Buat rekomendasi pembelian.',
    'Buat laporan penjualan bulanan.',
  ];
  const SUGGESTIONS_STAFF = [
    'Periksa produk dengan stok rendah.',
    'Apa produk terlaris minggu ini?',
    'Buat rekomendasi pembelian.',
    'Berapa stok beras sekarang?',
  ];
  /* Data keuangan hanya untuk owner. Pada versi nyata, batas ini dijaga server. */
  const FINANCIAL = /laporan|omzet|pendapatan|rekap|margin|laba|untung|profit|harga beli|modal|keuangan|penjualan hari ini/;
  const STEPS = {
    default: ['Memahami instruksi', 'Mengambil data toko', 'Menganalisis data', 'Menyusun jawaban'],
    restock: ['Memahami instruksi', 'Mengambil data inventaris', 'Menganalisis riwayat penjualan', 'Menghitung kebutuhan stok', 'Menyusun rekomendasi', 'Menunggu persetujuan Anda'],
  };

  const category = (q) => db.all('categories').find((c) => q.includes(c.name.toLowerCase()));
  const product = (q) => db.all('products').find((p) => q.includes(p.name.toLowerCase()))
    || db.all('products').find((p) => q.includes(p.name.toLowerCase().replace(/\s+\d+\s*(kg|g|l)$/, '')));

  function intentOf(q) {
    if (!isOwner() && FINANCIAL.test(q)) return 'restricted';
    if (/laporan|omzet|pendapatan|rekap/.test(q)) return 'report';
    if (/terlaris|paling laku|best seller/.test(q)) return 'top';
    if (/restock|rekomendasi|beli|pesan|kulakan/.test(q)) return 'restock';
    if (/rendah|menipis|habis/.test(q)) return 'low';
    if (/kondisi|analisis|ringkasan|bisnis/.test(q)) return 'summary';
    if (product(q)) return 'product';
    if (/stok/.test(q)) return 'low';
    if (/halo|hai|bantu|bisa apa/.test(q)) return 'help';
    return 'unknown';
  }

  function quantities(list) {
    const qty = {};
    list.forEach((inv) => inv.items.forEach((l) => {
      const row = (qty[l.productId] = qty[l.productId] || { name: l.name, unit: l.unit, qty: 0, total: 0 });
      row.qty += l.qty; row.total += l.qty * l.price;
    }));
    return Object.values(qty).sort((a, b) => b.qty - a.qty);
  }

  const answers = {
    restock(q) {
      const cat = category(q);
      const inScope = (p) => !cat || p.categoryId === cat.id;
      const low = S.lowStock().filter(inScope), out = S.outOfStock().filter(inScope);
      let targets = cat ? [...out, ...low.sort(byCover)] : S.urgent().sort(byCover);
      if (!targets.length) targets = [...out, ...low.sort(byCover)];
      const caution = /belikan|sekarang|langsung|otomatis/.test(q) ? ' Saya tidak bisa membeli langsung ke pemasok; keputusan tetap di tangan Anda.' : '';
      if (!targets.length) return { text: `Stok ${cat ? cat.name.toLowerCase() : 'toko'} aman. Tidak ada produk yang perlu dibeli saat ini.${caution}` };
      const items = targets.map((p) => {
        const pending = S.pendingFor(p.id)?.items.find((i) => i.productId === p.id);
        const perWeek = Math.round(S.soldQty(p.id, 30) / 30 * 7);
        return pending ? { ...pending } : {
          productId: p.id, name: p.name, unit: p.unit, currentStock: p.stock, recommendedQty: S.suggestQty(p), unitCost: p.buyPrice,
          reasoning: `Terjual ±${perWeek} ${p.unit}/minggu, ${p.stock === 0 ? 'stok sudah habis' : `stok habis dalam ${coverText(p)}`}.`,
        };
      });
      const cost = items.reduce((s, i) => s + i.recommendedQty * i.unitCost, 0);
      let text = cat
        ? `Di kategori ${cat.name} ada ${low.length} produk menipis dan ${out.length} habis. Berikut saran pembeliannya.`
        : `Saya telah menganalisis data inventaris. Ada ${low.length} produk dengan stok rendah dan ${S.urgent().length} di antaranya membutuhkan restock segera.`;
      if (!cat && out.length) text += ` Selain itu ${out.length} produk sudah habis: ${out.map((p) => p.name).join(', ')}.`;
      return {
        text: text + caution,
        stats: [['Stok Rendah', number(low.length)], ['Mendesak', number(cat ? targets.length : S.urgent().length)], ...(isOwner() ? [['Estimasi Biaya', rupiah(cost)]] : [])],
        table: { title: 'Rekomendasi Pembelian', head: ['Produk', 'Stok', 'Saran'], rows: items.map((i) => [i.name, `${db.find('products', i.productId).stock} ${i.unit}`, `${i.recommendedQty} ${i.unit}`]) },
        bars: { title: 'Rata-rata penjualan per minggu (30 hari terakhir)', items: items.map((i) => [i.name, Math.round(S.soldQty(i.productId, 30) / 30 * 7)]) },
        recommendation: { items, explanation: 'Jumlah saran memperhitungkan kecepatan penjualan 30 hari terakhir dan stok minimum.' },
      };
    },
    low() {
      const list = [...S.outOfStock(), ...S.lowStock().sort(byCover)];
      if (!list.length) return { text: 'Semua produk berada di atas stok minimum.' };
      return {
        text: `Ada ${S.lowStock().length} produk menipis dan ${S.outOfStock().length} produk habis.`,
        table: { title: 'Stok menipis dan habis', head: ['Produk', 'Stok', 'Minimum', 'Perkiraan habis'], rows: list.map((p) => [p.name, `${p.stock} ${p.unit}`, p.minStock, coverText(p)]) },
        link: { label: 'Lihat Produk', href: 'products.html?status=Menipis' },
      };
    },
    top(q) {
      const monthly = /bulan/.test(q);
      const list = monthly ? S.monthToDate() : S.invoicesBetween(S.daysAgo(6), S.daysAgo(0));
      const top = quantities(list).slice(0, 5);
      if (!top.length) return { text: 'Belum ada penjualan pada periode ini.' };
      return {
        text: `Produk terlaris ${monthly ? 'bulan ini' : 'dalam 7 hari terakhir'} adalah ${top[0].name}, terjual ${number(top[0].qty)} ${top[0].unit}.`,
        table: { title: '5 produk terlaris', head: isOwner() ? ['Produk', 'Terjual', 'Omzet'] : ['Produk', 'Terjual'], rows: top.map((r) => (isOwner() ? [r.name, `${number(r.qty)} ${r.unit}`, rupiah(r.total)] : [r.name, `${number(r.qty)} ${r.unit}`])) },
        link: { label: 'Lihat Produk', href: 'products.html' },
      };
    },
    report(q) {
      const named = MONTHS.findIndex((m) => new RegExp(`\\b${m}\\b`).test(q));
      let year = now().getFullYear();
      let index = now().getMonth();
      if (named >= 0) { if (named > index) year -= 1; index = named; } else if (/bulan lalu/.test(q)) index -= 1;
      const month = dayKey(toISO(new Date(year, index, 1))).slice(0, 7);
      const label = `${title(MONTHS[Number(month.slice(5)) - 1])} ${month.slice(0, 4)}`;
      const list = S.invoicesBetween(`${month}-01`, `${month}-31`);
      const summary = db.all('sales').find((s) => s.month === month);
      if (!list.length) {
        return { text: summary?.revenue ? `Omzet ${label}: ${rupiah(summary.revenue)}. Rincian invoice bulan ini tidak tersedia di data contoh.` : `Belum ada data penjualan untuk ${label}.` };
      }
      const total = S.revenue(list);
      const current = month === dayKey(toISO(now())).slice(0, 7);
      return {
        text: `Laporan penjualan ${label}${current ? ` (sampai tanggal ${now().getDate()})` : ''}.`,
        stats: [['Omzet', rupiah(total)], ['Jumlah Invoice', number(list.length)], ['Rata-rata', rupiah(total / list.length)]],
        table: { title: 'Produk terlaris', head: ['Produk', 'Terjual', 'Omzet'], rows: quantities(list).slice(0, 5).map((r) => [r.name, `${number(r.qty)} ${r.unit}`, rupiah(r.total)]) },
      };
    },
    summary() {
      if (!isOwner()) {
        return {
          text: `${S.bestSeller()?.product ? `Produk terlaris bulan ini ${S.bestSeller().product.name}. ` : ''}Ada ${S.lowStock().length} produk menipis, ${S.outOfStock().length} habis, dan ${S.pendingApprovals().length} rekomendasi menunggu persetujuan owner.`,
          stats: [['Produk menipis', number(S.lowStock().length)], ['Produk habis', number(S.outOfStock().length)], ['Total stok', `${number(S.totalStock())} unit`]],
        };
      }
      const sales = (ago) => S.revenue(S.invoicesBetween(S.daysAgo(ago), S.daysAgo(ago)));
      const change = S.change(sales(0), sales(1));
      const best = S.bestSeller();
      const pending = S.pendingApprovals().length;
      return {
        text: `Penjualan hari ini ${rupiah(sales(0))}${change === null ? '' : `, ${change >= 0 ? 'naik' : 'turun'} ${number(Math.abs(Math.round(change)))}% dari kemarin`}. `
          + `${best?.product ? `Produk terlaris bulan ini ${best.product.name}. ` : ''}`
          + `Ada ${S.lowStock().length} produk menipis, ${S.outOfStock().length} habis, dan ${pending} rekomendasi menunggu persetujuan.`,
        stats: [['Omzet bulan ini', rupiah(S.revenue(S.monthToDate()))], ['Order bulan ini', number(S.monthToDate().length)], ['Total stok', `${number(S.totalStock())} unit`]],
      };
    },
    product(q) {
      const p = product(q);
      return {
        text: `${p.name}: stok ${p.stock} ${p.unit} (minimum ${p.minStock}), status ${S.status(p)}. Terjual ${S.soldQty(p.id, 30)} ${p.unit} dalam 30 hari, perkiraan habis ${coverText(p)}.`,
        link: { label: 'Lihat Detail', href: `product-detail.html?id=${p.id}` },
      };
    },
    restricted: () => ({ text: 'Data keuangan seperti omzet, laba, dan harga beli hanya dapat dilihat owner. Saya bisa membantu soal stok, produk terlaris, dan usulan pembelian untuk disetujui owner.' }),
    help: () => ({ text: isOwner() ? 'Saya bisa merangkum kondisi bisnis, mengecek stok, mencari produk terlaris, membuat laporan bulanan, dan menyusun rekomendasi pembelian.' : 'Saya bisa mengecek stok, mencari produk terlaris, dan menyusun usulan pembelian yang diputuskan owner.' }),
    unknown: () => ({ text: 'Maaf, saya belum memahami itu. Versi ini masih simulasi berbasis kata kunci. Coba salah satu saran di bawah, atau sebut nama produk.' }),
  };

  function analyze(text) {
    const q = text.toLowerCase();
    const intent = intentOf(q);
    return { intent, steps: STEPS[intent] || STEPS.default, ...answers[intent](q) };
  }

  return { analyze, respond: async (text) => analyze(text), stepsFor: (text) => STEPS[intentOf(text.toLowerCase())] || STEPS.default, get SUGGESTIONS() { return isOwner() ? SUGGESTIONS_OWNER : SUGGESTIONS_STAFF; } };
})();
