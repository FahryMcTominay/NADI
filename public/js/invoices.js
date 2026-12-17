/* Invoice dan riwayat penjualan. */
NADI.ready.then(() => {
  const { $, $$, icon, paintIcons, rupiah, number, escape, date, dateShort, toISO, now, addDays, dayKey } = NADI.utils;
  const db = NADI.db, S = NADI.stats, ui = NADI.ui;
  const page = document.body.dataset.page;
  const BADGE = { Lunas: 'success', 'Belum Lunas': 'warning', Dibatalkan: 'danger' };
  const badge = (status) => `<span class="badge badge--${BADGE[status]}">${status}</span>`;
  const options = (list, selected = '') => list.map(([v, l]) => `<option value="${escape(v)}"${v === selected ? ' selected' : ''}>${escape(l)}</option>`).join('');
  const time = (iso) => iso.slice(11, 16).replace(':', '.');
  const stat = (label, value) => `<article class="card"><p class="stat__label">${label}</p><p class="stat__value">${value}</p></article>`;

  /* --- Semua Invoice --- */
  function list() {
    let current = 1;
    $('#status').innerHTML = options([['', 'Semua status'], ...Object.keys(BADGE).map((s) => [s, s])]);
    $('#method').innerHTML = options([['', 'Semua metode'], ['Tunai', 'Tunai'], ['Transfer', 'Transfer'], ['QRIS', 'QRIS']]);
    function render() {
      const q = $('#q').value.trim().toLowerCase(), status = $('#status').value, method = $('#method').value, from = $('#from').value, to = $('#to').value;
      const rows = db.all('invoices').filter((i) => (!q || `${i.number} ${i.customer}`.toLowerCase().includes(q)) && (!status || i.status === status)
        && (!method || i.paymentMethod === method) && (!from || dayKey(i.date) >= from) && (!to || dayKey(i.date) <= to))
        .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
      const valid = rows.filter((i) => i.status !== 'Dibatalkan');
      $('#summary').innerHTML = !NADI.auth.isOwner() ? stat('Jumlah Invoice', number(rows.length)) : stat('Jumlah Invoice', number(rows.length)) + stat('Nilai Penjualan', rupiah(S.revenue(valid))) + stat('Belum Lunas', rupiah(S.revenue(valid.filter((i) => i.status === 'Belum Lunas'))));
      if (!rows.length) { $('#list').innerHTML = ui.state('empty', 'Invoice tidak ditemukan', 'Ubah filter atau buat invoice baru.'); paintIcons(); return; }
      const result = ui.paged(rows, current, [['Nomor'], ['Tanggal'], ['Pelanggan'], ['Pembayaran'], ['Total', 'num'], ['Status']], (i) => `<tr>
        <td data-label="Nomor"><a href="invoice-detail.html?id=${escape(i.id)}">${escape(i.number)}</a></td>
        <td data-label="Tanggal">${date(i.date)}, ${time(i.date)}</td><td data-label="Pelanggan">${escape(i.customer)}</td>
        <td data-label="Pembayaran">${escape(i.paymentMethod)}</td><td data-label="Total" class="num">${rupiah(i.total)}</td>
        <td data-label="Status">${badge(i.status)}</td></tr>`);
      current = result.at;
      $('#list').innerHTML = result.html;
    }
    $$('.filters .input').forEach((el) => el.addEventListener('input', () => { current = 1; render(); }));
    document.addEventListener('click', (e) => { const to = e.target.closest('[data-page-to]'); if (to) { current = Number(to.dataset.pageTo); render(); } });
    document.addEventListener('nadi:change', render);
    render();
  }

  /* --- Buat Invoice --- */
  function create() {
    const lines = [];
    const addLine = (productId = '') => lines.push({ productId, qty: 1 });
    addLine(new URLSearchParams(location.search).get('product') || '');
    let dirty = false;
    const products = () => [...db.all('products')].sort((a, b) => a.name.localeCompare(b.name));

    $('#meta').textContent = `${date(toISO(now()))} · stok berkurang otomatis setelah disimpan.`;
    $('#customers').innerHTML = [...new Set(db.all('invoices').map((i) => i.customer))].map((c) => `<option value="${escape(c)}">`).join('');

    const subtotal = () => lines.reduce((s, l) => s + (db.find('products', l.productId)?.sellPrice || 0) * (l.qty > 0 ? l.qty : 0), 0);

    /* Hanya perbarui angka agar fokus input tidak hilang. */
    function totals() {
      lines.forEach((l, i) => {
        const p = db.find('products', l.productId);
        const row = $$('.line')[i];
        $('.line__total', row).textContent = rupiah((p?.sellPrice || 0) * (l.qty > 0 ? l.qty : 0));
        const wanted = lines.filter((x) => x.productId === l.productId).reduce((s, x) => s + (x.qty || 0), 0);
        const note = $('small', row);
        note.textContent = p ? `${rupiah(p.sellPrice)} per ${p.unit} · stok ${p.stock} ${p.unit}${wanted > p.stock ? ' (tidak cukup)' : ''}` : '';
        note.classList.toggle('is-over', !!p && wanted > p.stock);
      });
      const sub = subtotal();
      $('#subtotal').textContent = rupiah(sub);
      $('#total').textContent = rupiah(Math.max(0, sub - (Number($('#discount').value) || 0)));
    }
    function renderLines() {
      const list = products();
      $('#lines').innerHTML = lines.map((l, i) => `<div class="line" data-index="${i}">
        <label class="field"><span class="field__label">Produk</span><select class="input" data-product>${options([['', 'Pilih produk'], ...list.map((p) => [p.id, `${p.name}${p.stock ? '' : ' (habis)'}`])], l.productId)}</select></label>
        <label class="field"><span class="field__label">Jumlah</span><input class="input" type="number" min="1" step="1" inputmode="numeric" value="${l.qty || ''}" data-qty></label>
        <span class="line__total"></span>
        <button type="button" class="icon-btn" data-remove="${i}" aria-label="Hapus baris" ${lines.length === 1 ? 'disabled' : ''}>${icon('trash-2')}</button>
        <small></small></div>`).join('');
      paintIcons();
      totals();
    }

    const form = $('#invoice-form');
    /* Toko baru belum punya produk: tampilkan penjelasan, jangan biarkan formulir kosong dikirim. */
    if (!products().length) {
      $('#lines').innerHTML = ui.state('empty', 'Belum ada produk', 'Tambahkan produk terlebih dahulu sebelum membuat invoice.');
      $('[data-add-line]', form).hidden = true;
      $('button[type="submit"]', form).disabled = true;
      paintIcons();
      return;
    }
    form.addEventListener('input', (e) => {
      dirty = true;
      $('#error').hidden = true;
      const row = e.target.closest('.line');
      if (row) {
        const l = lines[Number(row.dataset.index)];
        if (e.target.matches('[data-product]')) l.productId = e.target.value;
        if (e.target.matches('[data-qty]')) l.qty = Number(e.target.value);
      }
      totals();
    });
    form.addEventListener('click', (e) => {
      if (e.target.closest('[data-add-line]')) { addLine(); dirty = true; renderLines(); }
      const remove = e.target.closest('[data-remove]');
      if (remove) { lines.splice(Number(remove.dataset.remove), 1); dirty = true; renderLines(); }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const button = $('button[type="submit"]', form);
      if (button) button.disabled = true;
      try {
        const invoice = await db.createInvoice({
          customer: $('#customer').value.trim(), lines, discount: Number($('#discount').value || 0),
          paymentMethod: $('#method').value, status: $('#pay-status').value,
        });
        dirty = false;
        location.href = `invoice-detail.html?id=${encodeURIComponent(invoice.id)}&saved=1`;
      } catch (error) {
        $('#error').textContent = error.message;
        $('#error').hidden = false;
        if (button) button.disabled = false;
      }
    });
    window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
    renderLines();
  }

  /* --- Detail Invoice --- */
  function detail() {
    const params = new URLSearchParams(location.search);
    const id = params.get('id');
    function render() {
      const inv = db.find('invoices', id);
      if (!inv) { $('#detail').innerHTML = ui.state('error', 'Invoice tidak ditemukan', 'Invoice mungkin sudah dihapus.'); paintIcons(); return; }
      const shop = db.load().business;
      const void_ = inv.status === 'Dibatalkan';
      $('#detail').innerHTML = `
        <div class="invoice-actions no-print">
          ${void_ ? '' : `<label>Status <select class="input" id="set-status">${options([['Lunas', 'Lunas'], ['Belum Lunas', 'Belum Lunas']], inv.status)}</select></label>
          <button type="button" class="btn btn--danger" data-owner data-cancel-invoice>Batalkan Invoice</button>`}
          <button type="button" class="btn btn--primary" data-print>${icon('printer')}Cetak</button>
        </div>
        <article class="card sheet-invoice">
          ${void_ ? '<p class="void">INVOICE DIBATALKAN</p>' : ''}
          <header>
            <div><h2>${escape(shop.name)}</h2><p class="muted">${escape(shop.address)}<br>${escape(shop.phone)}</p></div>
            <div class="right"><h2>${escape(inv.number)}</h2><p class="muted">${date(inv.date)}, ${time(inv.date)}<br>${escape(inv.paymentMethod)} · ${badge(inv.status)}</p></div>
          </header>
          <p style="margin-bottom:12px">Kepada: <strong>${escape(inv.customer)}</strong>${inv.cashier ? ` · Kasir: ${escape(inv.cashier)}` : ''}</p>
          ${ui.table([['Produk'], ['Jumlah', 'num'], ['Harga', 'num'], ['Total', 'num']], inv.items.map((l) => `<tr><td data-label="Produk">${escape(l.name)}</td><td data-label="Jumlah" class="num">${l.qty} ${escape(l.unit)}</td><td data-label="Harga" class="num">${rupiah(l.price)}</td><td data-label="Total" class="num">${rupiah(l.qty * l.price)}</td></tr>`).join(''))}
          <div class="totals">
            <div class="sum-row"><span>Subtotal</span><span>${rupiah(inv.subtotal)}</span></div>
            <div class="sum-row"><span>Diskon</span><span>${rupiah(-inv.discount)}</span></div>
            <div class="sum-row sum-row--total"><strong>Total</strong><strong>${rupiah(inv.total)}</strong></div>
          </div>
        </article>`;
      paintIcons();
    }
    document.addEventListener('change', async (e) => {
      if (e.target.id !== 'set-status') return;
      try {
        await db.setInvoiceStatus(id, e.target.value);
        ui.toast('Status pembayaran diperbarui.');
      } catch (error) { ui.toast(error.message, 'error'); render(); }
    });
    document.addEventListener('click', async (e) => {
      if (e.target.closest('[data-print]')) window.print();
      if (!e.target.closest('[data-cancel-invoice]')) return;
      const ok = await ui.modal({ title: 'Batalkan invoice?', message: 'Stok dikembalikan dan invoice tidak dihitung dalam omzet. Tindakan ini tidak bisa diurungkan.', confirmText: 'Batalkan invoice', cancelText: 'Kembali', variant: 'danger' });
      if (!ok) return;
      try { await db.cancelInvoice(id); ui.toast('Invoice dibatalkan, stok dikembalikan.'); }
      catch (error) { ui.toast(error.message, 'error'); }
    });
    document.addEventListener('nadi:change', render);
    render();
    if (params.get('saved')) { ui.toast('Invoice disimpan.'); history.replaceState(null, '', `?id=${id}`); }
  }

  /* --- Riwayat Penjualan --- */
  function history_() {
    let current = 1, chart, report = null;
    const day = (n) => dayKey(toISO(addDays(now(), -n)));
    const monthStart = (back) => dayKey(toISO(new Date(now().getFullYear(), now().getMonth() - back, 1)));
    const PERIODS = {
      7: ['7 hari terakhir', () => [day(6), day(0)]],
      30: ['30 hari terakhir', () => [day(29), day(0)]],
      month: ['Bulan ini', () => [monthStart(0), day(0)]],
      last: ['Bulan lalu', () => [monthStart(1), dayKey(toISO(new Date(now().getFullYear(), now().getMonth(), 0)))]],
      custom: ['Pilih tanggal', null],
    };
    $('#period').innerHTML = options(Object.entries(PERIODS).map(([k, v]) => [k, v[0]]), '30');

    function range() {
      const preset = PERIODS[$('#period').value][1];
      if (preset) { const [from, to] = preset(); $('#from').value = from; $('#to').value = to; }
      return [$('#from').value, $('#to').value];
    }
    function render() {
      const [from, to] = range();
      const fail = (message) => { $('#summary').innerHTML = ''; $('#list').innerHTML = ui.state('error', 'Rentang tanggal tidak valid', message); chart?.destroy(); chart = null; paintIcons(); };
      if (!from || !to) return fail('Isi tanggal awal dan akhir.');
      if (from > to) return fail('Tanggal awal harus sebelum tanggal akhir.');
      if ((new Date(to) - new Date(from)) / 864e5 > 366) return fail('Rentang maksimal satu tahun.');
      const invoices = S.invoicesBetween(from, to);
      const rows = invoices.flatMap((inv) => inv.items.map((l) => ({ inv, l }))).sort((a, b) => b.inv.date.localeCompare(a.inv.date));
      $('#range-note').textContent = `${date(from)} – ${date(to)}. Invoice dibatalkan tidak dihitung.`;
      $('#summary').innerHTML = stat('Omzet', rupiah(S.revenue(invoices))) + stat('Transaksi', number(invoices.length)) + stat('Unit Terjual', number(rows.reduce((s, r) => s + r.l.qty, 0)));

      report = { from, to, invoices, rows };
      const perDay = {};
      invoices.forEach((i) => { perDay[dayKey(i.date)] = (perDay[dayKey(i.date)] || 0) + i.total; });
      const days = [];
      for (let d = new Date(`${from}T12:00:00`); dayKey(toISO(d)) <= to; d = addDays(d, 1)) days.push(dayKey(toISO(d)));
      chart?.destroy();
      if (window.Chart) chart = new Chart($('#history-chart'), {
        type: 'bar',
        data: { labels: days.map(dateShort), datasets: [{ label: 'Omzet', data: days.map((d) => perDay[d] || 0), backgroundColor: '#27867F', borderRadius: 3, maxBarThickness: 28 }] },
        options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => rupiah(c.raw) } } },
          scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { maxTicksLimit: 5, callback: (v) => `${(v / 1e6).toLocaleString('id-ID')} jt` } } } },
      });

      if (!rows.length) { $('#list').innerHTML = ui.state('empty', 'Belum ada penjualan', 'Tidak ada transaksi pada periode ini.'); paintIcons(); return; }
      const result = ui.paged(rows, current, [['Tanggal'], ['Invoice'], ['Produk'], ['Jumlah', 'num'], ['Total', 'num']], ({ inv, l }) => `<tr>
        <td data-label="Tanggal">${date(inv.date)}</td><td data-label="Invoice"><a href="invoice-detail.html?id=${escape(inv.id)}">${escape(inv.number)}</a></td>
        <td data-label="Produk">${escape(l.name)}</td><td data-label="Jumlah" class="num">${l.qty} ${escape(l.unit)}</td><td data-label="Total" class="num">${rupiah(l.qty * l.price)}</td></tr>`);
      current = result.at;
      $('#list').innerHTML = result.html;
    }
    /* Laporan cetak berisi semua baris (bukan hanya halaman yang tampil) dan grafik sebagai gambar. */
    function printReport() {
      if (!report || !report.rows.length) { ui.toast('Belum ada penjualan pada periode ini untuk dicetak.', 'error'); return; }
      const { from, to, invoices, rows } = report;
      const shop = db.load().business;
      const total = S.revenue(invoices);
      const byProduct = {};
      rows.forEach(({ l }) => { const r = byProduct[l.name] || (byProduct[l.name] = { qty: 0, total: 0, unit: l.unit }); r.qty += l.qty; r.total += l.qty * l.price; });
      const top = Object.entries(byProduct).sort((a, b) => b[1].total - a[1].total);
      const image = chart ? chart.toBase64Image() : '';
      $('#report-sheet').innerHTML = `
        <header><h1>${escape(shop.name)}</h1><p>${escape(shop.address)} · ${escape(shop.phone)}</p></header>
        <h2>Laporan Penjualan</h2>
        <p>Periode: ${date(from)} – ${date(to)}. Dicetak ${date(toISO(now()))} oleh ${escape(NADI.auth.user().name)}. Invoice dibatalkan tidak dihitung.</p>
        <div class="report-summary"><div><small>Omzet</small><strong>${rupiah(total)}</strong></div><div><small>Transaksi</small><strong>${number(invoices.length)}</strong></div><div><small>Unit Terjual</small><strong>${number(rows.reduce((s, r) => s + r.l.qty, 0))}</strong></div><div><small>Rata-rata per Transaksi</small><strong>${rupiah(invoices.length ? total / invoices.length : 0)}</strong></div></div>
        ${image ? `<img class="report-chart" src="${image}" alt="Grafik omzet harian">` : ''}
        <h3>Rekap per Produk</h3>
        <table><thead><tr><th>Produk</th><th class="r">Terjual</th><th class="r">Omzet</th></tr></thead><tbody>${top.map(([name, r]) => `<tr><td>${escape(name)}</td><td class="r">${number(r.qty)} ${escape(r.unit)}</td><td class="r">${rupiah(r.total)}</td></tr>`).join('')}</tbody></table>
        <h3>Rincian Transaksi</h3>
        <table><thead><tr><th>Tanggal</th><th>Invoice</th><th>Produk</th><th class="r">Jumlah</th><th class="r">Total</th></tr></thead><tbody>${rows.map(({ inv, l }) => `<tr><td>${date(inv.date)}</td><td>${escape(inv.number)}</td><td>${escape(l.name)}</td><td class="r">${l.qty} ${escape(l.unit)}</td><td class="r">${rupiah(l.qty * l.price)}</td></tr>`).join('')}</tbody></table>`;
      document.body.classList.add('is-printing-report');
      window.addEventListener('afterprint', () => document.body.classList.remove('is-printing-report'), { once: true });
      window.print();
    }
    $('#print-report').addEventListener('click', printReport);
    $('#period').addEventListener('input', () => { current = 1; render(); });
    ['#from', '#to'].forEach((s) => $(s).addEventListener('input', () => { $('#period').value = 'custom'; current = 1; render(); }));
    document.addEventListener('click', (e) => { const to = e.target.closest('[data-page-to]'); if (to) { current = Number(to.dataset.pageTo); render(); } });
    document.addEventListener('nadi:change', render);
    render();
  }

  ({ invoices: list, 'create-invoice': create, 'invoice-detail': detail, 'sales-history': history_ })[page]?.();
});
