/* Beranda: semua angka dihitung dari NADI.stats. */
NADI.ready.then(() => {
  const { $, $$, icon, paintIcons, rupiah, number, escape, now, toISO, addDays, dateShort, dateLong, dayKey, MONTHS } = NADI.utils;
  const S = NADI.stats;
  const db = NADI.db;
  const charts = {};
  let range = 12;

  const percent = (value) => `${value >= 0 ? '+' : ''}${value.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
  const millions = (value) => (value / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 2 });

  function renderStats() {
    const monthOrders = S.monthToDate().length;
    const orderChange = S.change(monthOrders, S.monthToDate(1).length);
    const dayRevenue = (ago) => S.revenue(S.invoicesBetween(S.daysAgo(ago), S.daysAgo(ago)));
    const today = dayRevenue(0);
    const salesChange = S.change(today, dayRevenue(1));
    const top = S.bestSeller();
    const low = S.lowStock().length, out = S.outOfStock().length;
    const owner = NADI.auth.isOwner();
    const cards = [
      ['Total Order', number(monthOrders), orderChange === null ? 'Bulan ini' : `${percent(orderChange)} dari bulan lalu`, orderChange < 0],
      ['Penjualan Hari Ini', rupiah(today), salesChange === null ? 'Belum ada pembanding' : `${percent(salesChange)} dari kemarin`, salesChange < 0],
      ['Produk Terlaris', top?.product ? escape(top.product.name) : '-', top ? `${number(top.qty)} ${escape(top.product?.unit || '')} terjual bulan ini` : 'Belum ada penjualan'],
      ['Total Stok', `${number(S.totalStock())} unit`, `${low} menipis · ${out} habis`, low + out > 0],
    ];
    $('#stats').innerHTML = cards.filter((c) => owner || c[0] !== 'Penjualan Hari Ini').map(([label, value, note, warn]) => `<article class="card"><p class="stat__label">${label}</p><p class="stat__value">${value}</p><p class="stat__note${warn ? ' stat__note--warning' : ''}">${note}</p></article>`).join('');
    $('.insight').hidden = !S.prefs().showInsight;
    $('#today').textContent = dateLong(now());
    $('#insight').textContent = low + out
      ? `NADI menemukan ${low} produk dengan stok rendah${out ? ` dan ${out} produk habis` : ''} berdasarkan riwayat penjualan.`
      : 'Semua stok berada di atas batas minimum.';
  }

  /* Label nilai di atas batang. */
  const barLabels = {
    id: 'barLabels',
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      ctx.save();
      ctx.font = '600 10px Inter, sans-serif'; ctx.fillStyle = '#64748B'; ctx.textAlign = 'center';
      chart.getDatasetMeta(0).data.forEach((bar, i) => ctx.fillText(millions(chart.data.datasets[0].data[i]), bar.x, bar.y - 6));
      ctx.restore();
    },
  };

  function draw(id, config) {
    charts[id]?.destroy();
    const canvas = $(`#${id}`);
    if (!window.Chart) { canvas.parentElement.innerHTML = NADI.ui.state('error', 'Grafik gagal dimuat', 'File Chart.js tidak ditemukan.'); return; }
    config.options = { responsive: true, maintainAspectRatio: false, animation: false, ...config.options };
    charts[id] = new Chart(canvas, config);
  }
  const noLegend = { legend: { display: false } };
  const plainX = { grid: { display: false }, border: { display: false } };

  function renderRevenue() {
    const data = S.monthlyRevenue().slice(-range);
    const label = (m) => MONTHS[Number(m.month.slice(5)) - 1];
    $('#revenue-title').textContent = `Pendapatan Bulanan ${now().getFullYear()}`;
    $('#revenue-note').textContent = `Dalam juta Rupiah · ${MONTHS[now().getMonth()]} s.d. tanggal ${now().getDate()}`;
    draw('revenue-chart', {
      type: 'bar',
      data: { labels: data.map(label), datasets: [{ label: 'Pendapatan', data: data.map((m) => m.revenue), backgroundColor: data.map((_, i) => (i === data.length - 1 ? '#10B981' : '#27867F')), borderRadius: 4, maxBarThickness: 36 }] },
      options: { layout: { padding: { top: 18 } }, plugins: { ...noLegend, tooltip: { callbacks: { label: (c) => rupiah(c.raw) } } }, scales: { x: plainX, y: { display: false, beginAtZero: true } } },
      plugins: [barLabels],
    });
  }

  function renderInventory() {
    const month = dayKey(toISO(now())).slice(0, 7);
    $('#inventory-note').textContent = `Jumlah produk per status, Jan–Des ${now().getFullYear()}`;
    const low = S.lowStock().length, out = S.outOfStock().length;
    const rows = db.all('sales').filter((s) => s.month < month).concat({ month, low, out, available: db.all('products').length - low - out });
    const line = (label, key, color) => ({ label, data: rows.map((r) => r[key]), borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: .25 });
    draw('inventory-chart', {
      type: 'line',
      data: { labels: rows.map((r) => MONTHS[Number(r.month.slice(5)) - 1]), datasets: [line('Tersedia', 'available', '#27867F'), line('Menipis', 'low', '#F59E0B'), line('Habis', 'out', '#EF4444')] },
      options: { interaction: { mode: 'index', intersect: false }, plugins: { legend: { align: 'start', labels: { usePointStyle: true, boxWidth: 6, boxHeight: 6 } } }, scales: { x: plainX, y: { beginAtZero: true, ticks: { maxTicksLimit: 4 } } } },
    });
  }

  function renderSales() {
    const days = Array.from({ length: 14 }, (_, i) => dayKey(toISO(addDays(now(), i - 13))));
    draw('sales-chart', {
      type: 'line',
      data: { labels: days.map(dateShort), datasets: [{ label: 'Omzet', data: days.map((d) => S.revenue(S.invoicesBetween(d, d))), borderColor: '#10B981', backgroundColor: 'rgba(16,185,129,.12)', fill: true, tension: .3, pointRadius: 3 }] },
      options: { plugins: { ...noLegend, tooltip: { callbacks: { label: (c) => rupiah(c.raw) } } }, scales: { x: plainX, y: { beginAtZero: true, ticks: { maxTicksLimit: 5, callback: (v) => `${millions(v)} jt` } } } },
    });
    const qty = {};
    S.monthToDate().forEach((inv) => inv.items.forEach((l) => { qty[l.productId] = (qty[l.productId] || 0) + l.qty; }));
    const top = Object.entries(qty).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => [db.find('products', id)?.name || 'Produk dihapus', n]);
    if (!NADI.auth.isOwner()) {
      const counts = [S.status ? db.all('products').filter((p) => S.status(p) === 'Tersedia').length : 0, S.lowStock().length, S.outOfStock().length];
      draw('status-chart', { type: 'doughnut', data: { labels: ['Tersedia', 'Menipis', 'Habis'], datasets: [{ data: counts, backgroundColor: ['#10B981', '#F59E0B', '#EF4444'], borderWidth: 0 }] },
        options: { cutout: '62%', plugins: { legend: { display: true, position: 'bottom' } } } });
      const me = NADI.auth.user().name;
      const mine = db.all('approvals').filter((a) => a.proposedBy === me).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
      $('#my-requests').innerHTML = mine.length
        ? mine.map((a) => `<li><a href="pages/approval-detail.html?id=${escape(a.id)}">${escape(a.title)}</a><small>${a.status === 'Pending' ? 'Menunggu owner' : a.status === 'Approved' ? 'Disetujui' : 'Ditolak'} · ${dateShort(a.createdAt)}</small></li>`).join('')
        : '<li>Belum ada pengajuan. Usulkan pembelian lewat AI Chat atau ajukan produk baru.</li>';
    }
    draw('top-chart', {
      type: 'bar',
      data: { labels: top.map(([name]) => (name.length > 22 ? `${name.slice(0, 21)}…` : name)), datasets: [{ label: 'Terjual', data: top.map(([, n]) => n), backgroundColor: '#27867F', borderRadius: 4, maxBarThickness: 18 }] },
      options: { indexAxis: 'y', plugins: noLegend, scales: { x: { beginAtZero: true, ticks: { maxTicksLimit: 5 } }, y: plainX } },
    });
  }

  const byCover = (a, b) => S.daysOfCover(a) - S.daysOfCover(b);

  function renderAttention() {
    const list = S.lowStock().sort(byCover).slice(0, 3);
    $('#attention').innerHTML = list.length ? list.map((p) => `<article class="product-alert">
      <div class="product-alert__top"><a href="pages/product-detail.html?id=${p.id}">${escape(p.name)}</a><span class="badge badge--warning">Menipis</span></div>
      <small>SKU ${escape(p.sku)}</small>
      <span>Stok ${p.stock} · Min. ${p.minStock}</span>
      <button type="button" class="btn" data-reorder="${p.id}">Pesan Ulang</button>
    </article>`).join('') : NADI.ui.state('empty', 'Stok aman', 'Tidak ada produk yang menipis.');
  }

  function ago(iso) {
    const minutes = Math.max(0, Math.round((now() - new Date(iso)) / 60000));
    if (minutes < 1) return 'baru saja';
    if (minutes < 60) return `${minutes} menit lalu`;
    if (dayKey(iso) === dayKey(toISO(now()))) return `${Math.floor(minutes / 60)} jam lalu`;
    const time = iso.slice(11, 16).replace(':', '.');
    return dayKey(iso) === S.daysAgo(1) ? `Kemarin, ${time}` : `${dateShort(iso)}, ${time}`;
  }
  function renderFeed() {
    const items = [...db.all('activities')].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    $('#feed').innerHTML = items.length
      ? items.map((a) => `<li data-type="${escape(a.type)}">${escape(a.title)}<small>${NADI.auth.isOwner() || a.type !== 'sale' ? `${escape(a.detail)} · ` : ''}${ago(a.date)}</small></li>`).join('')
      : '<li>Belum ada aktivitas.</li>';
  }

  const { reorder, showRecommendations } = NADI.recommend;

  function showAllLow() {
    const list = [...S.outOfStock(), ...S.lowStock().sort(byCover)];
    const dlg = NADI.ui.panel('Stok menipis dan habis', list.map((p) => `<div class="rec-row">
      <span>${escape(p.name)}<small>Stok ${p.stock} ${escape(p.unit)} · Min. ${p.minStock}</small></span>
      <button type="button" class="btn" data-reorder="${p.id}">Pesan Ulang</button></div>`).join('') || NADI.ui.state('empty', 'Stok aman', 'Tidak ada produk yang perlu dipesan.'));
    dlg.addEventListener('click', (e) => { if (e.target.closest('[data-reorder]')) dlg.close(); });
  }

  function render() {
    renderStats();
    if (NADI.auth.isOwner()) renderRevenue();
    renderInventory(); renderSales(); renderAttention(); renderFeed();
    paintIcons();
  }
  render();
  document.addEventListener('nadi:change', render);

  if (new URLSearchParams(location.search).get('denied')) {
    NADI.ui.toast('Halaman itu hanya untuk owner.', 'error');
    history.replaceState(null, '', location.pathname);
  }
  document.addEventListener('click', (e) => {
    const rangeBtn = e.target.closest('[data-range]');
    if (rangeBtn) {
      range = Number(rangeBtn.dataset.range);
      $$('[data-range]').forEach((b) => b.setAttribute('aria-pressed', b === rangeBtn));
      renderRevenue();
    }
    const reorderBtn = e.target.closest('[data-reorder]');
    if (reorderBtn) reorder(reorderBtn.dataset.reorder);
    if (e.target.closest('[data-recommendations]')) showRecommendations();
    if (e.target.closest('[data-all-low]')) showAllLow();
  });
});
