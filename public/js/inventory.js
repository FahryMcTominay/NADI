/* Halaman inventori. Setiap halaman dipilih lewat data-page pada <body>. */
NADI.ready.then(() => {
  const { $, $$, icon, paintIcons, rupiah, number, escape, dateShort, date, now, toISO, addDays, dayKey } = NADI.utils;
  const db = NADI.db, S = NADI.stats, ui = NADI.ui;
  const page = document.body.dataset.page;
  const params = new URLSearchParams(location.search);
  const badge = { Tersedia: 'success', Menipis: 'warning', Habis: 'danger' };

  const categoryName = (id) => db.find('categories', id)?.name || '-';
  const thumb = (p, large) => `<span class="thumb${large ? ' thumb--lg' : ''}">${p.image ? `<img src="${escape(p.image)}" alt="">` : escape(p.name.charAt(0).toUpperCase())}</span>`;
  const options = (list, selected) => list.map(([value, label]) => `<option value="${escape(value)}"${value === selected ? ' selected' : ''}>${escape(label)}</option>`).join('');
  const { table } = ui;
  const paged = (list, current, head, row) => ui.paged(list, current, head, row);

  const movementHead = [['Tanggal'], ['Produk'], ['Jenis'], ['Jumlah', 'num'], ['Stok Sebelum', 'num'], ['Stok Baru', 'num'], ['Referensi']];
  function movementRow(m) {
    const product = db.find('products', m.productId);
    const name = product ? `<a href="product-detail.html?id=${product.id}">${escape(product.name)}</a>` : `${escape(m.productName || 'Produk')} (dihapus)`;
    return `<tr><td data-label="Tanggal">${date(m.date)}</td><td data-label="Produk">${name}</td><td data-label="Jenis">${escape(m.type)}</td>
      <td data-label="Jumlah" class="num ${m.qty > 0 ? 'qty-in' : 'qty-out'}">${m.qty > 0 ? '▲ +' : '▼ '}${m.qty}</td>
      <td data-label="Stok Sebelum" class="num">${m.previousStock}</td><td data-label="Stok Baru" class="num">${m.newStock}</td>
      <td data-label="Referensi">${escape(m.reference)}</td></tr>`;
  }

  async function confirmDelete(id) {
    const p = db.find('products', id);
    const pending = S.pendingFor(id);
    const ok = await ui.modal({ title: `Hapus ${p.name}?`, message: `Produk akan dihapus permanen. Riwayat invoice dan stok tetap disimpan.${pending ? ' Produk ini masih ada di rekomendasi yang menunggu persetujuan.' : ''}`, confirmText: 'Hapus', variant: 'danger' });
    if (!ok) return false;
    try {
      await db.deleteProduct(id);
      ui.toast('Produk dihapus.');
      return true;
    } catch (error) { ui.toast(error.message, 'error'); return false; }
  }

  /* --- Ubah stok (penjualan dicatat lewat invoice agar omzet ikut tercatat) --- */
  const ADJUSTMENTS = {
    beli: ['Pembelian (masuk)', 'Pembelian', 1],
    'retur-masuk': ['Retur dari pelanggan (masuk)', 'Retur', 1],
    'retur-keluar': ['Retur ke pemasok (keluar)', 'Retur', -1],
    tambah: ['Penyesuaian: tambah', 'Penyesuaian Stok', 1],
    kurang: ['Penyesuaian: kurangi', 'Penyesuaian Stok', -1],
  };
  function changeStock(id) {
    const p = db.find('products', id);
    ui.form({
      title: `Ubah stok · ${p.name}`,
      fields: [
        { name: 'kind', label: 'Jenis perubahan', type: 'select', value: 'beli', options: Object.entries(ADJUSTMENTS).filter(([k]) => NADI.auth.isOwner() || k === 'beli').map(([k, v]) => [k, v[0]]), hint: NADI.auth.isOwner() ? 'Penjualan dicatat lewat invoice.' : 'Karyawan hanya mencatat barang masuk. Koreksi stok oleh owner.' },
        { name: 'qty', label: `Jumlah (${p.unit})`, type: 'number', min: 1, required: true, hint: `Stok sekarang: ${p.stock} ${p.unit}` },
        { name: 'reference', label: 'Referensi / keterangan', required: true },
      ],
      onSave: async ({ kind, qty, reference }) => {
        const [, type, sign] = ADJUSTMENTS[kind];
        await db.adjustStock(id, qty * sign, type, reference);
        ui.toast('Stok diperbarui.');
      },
    });
  }

  /* --- Semua Produk --- */
  function products() {
    let current = 1;
    $('#q').value = params.get('q') || '';
    $('#status').innerHTML = options([['', 'Semua status'], ['Tersedia', 'Tersedia'], ['Menipis', 'Menipis'], ['Habis', 'Habis']], params.get('status') || '');
    $('#category').innerHTML = options([['', 'Semua kategori'], ...db.all('categories').map((c) => [c.id, c.name])], params.get('category') || '');

    if (!NADI.auth.isOwner()) { const add = $('a[href="add-product.html"]'); if (add) add.textContent = '+ Ajukan Produk'; }
    function render() {
      const q = $('#q').value.trim().toLowerCase(), category = $('#category').value, status = $('#status').value;
      const list = db.all('products').filter((p) => `${p.name} ${p.sku}`.toLowerCase().includes(q) && (!category || p.categoryId === category) && (!status || S.status(p) === status));
      $('#summary').textContent = `${db.all('products').length} produk · ${number(S.totalStock())} unit stok`;
      if (!list.length) { $('#list').innerHTML = ui.state('empty', 'Produk tidak ditemukan', 'Ubah pencarian atau filter, atau tambahkan produk baru.'); paintIcons(); return; }
      const result = paged(list, current, [['Produk'], ['Kategori'], ['Harga Jual', 'num'], ['Stok', 'num'], ['Status'], ['Aksi', 'num']], (p) => `<tr>
        <td class="cell-main" data-label="Produk"><span class="product-cell">${thumb(p)}<span><a href="product-detail.html?id=${p.id}">${escape(p.name)}</a><br><small class="muted">${escape(p.sku)}</small></span></span></td>
        <td data-label="Kategori">${escape(categoryName(p.categoryId))}</td>
        <td data-label="Harga Jual" class="num">${rupiah(p.sellPrice)}</td>
        <td data-label="Stok" class="num">${number(p.stock)} ${escape(p.unit)}</td>
        <td data-label="Status"><span class="badge badge--${badge[S.status(p)]}">${S.status(p)}</span></td>
        <td data-label="Aksi"><span class="actions">
          <a class="icon-btn" href="product-detail.html?id=${p.id}" aria-label="Lihat ${escape(p.name)}">${icon('eye')}</a>
          <a class="icon-btn" data-owner href="edit-product.html?id=${p.id}" aria-label="Edit ${escape(p.name)}">${icon('pencil')}</a>
          <button type="button" class="icon-btn" data-owner data-delete="${p.id}" aria-label="Hapus ${escape(p.name)}">${icon('trash-2')}</button></span></td></tr>`);
      current = result.at;
      $('#list').innerHTML = result.html;
      paintIcons();
    }
    $$('.filters .input').forEach((el) => el.addEventListener('input', () => { current = 1; render(); }));
    document.addEventListener('click', (e) => {
      const to = e.target.closest('[data-page-to]');
      if (to) { current = Number(to.dataset.pageTo); render(); }
      const del = e.target.closest('[data-delete]');
      if (del) confirmDelete(del.dataset.delete);
    });
    document.addEventListener('nadi:change', render);
    render();
  }

  /* --- Pergerakan Stok --- */
  function movements() {
    let current = 1;
    $('#type').innerHTML = options([['', 'Semua jenis'], ...['Penjualan', 'Pembelian', 'Penyesuaian Stok', 'Retur'].map((t) => [t, t])], '');
    $('#product').innerHTML = options([['', 'Semua produk'], ...[...db.all('products')].sort((a, b) => a.name.localeCompare(b.name)).map((p) => [p.id, p.name])], params.get('product') || '');
    function render() {
      const q = $('#q').value.trim().toLowerCase(), product = $('#product').value, type = $('#type').value, from = $('#from').value, to = $('#to').value;
      if (from && to && from > to) { $('#list').innerHTML = ui.state('error', 'Rentang tanggal tidak valid', 'Tanggal awal harus sebelum tanggal akhir.'); paintIcons(); return; }
      const list = db.all('stockMovements').filter((m) => (!product || m.productId === product) && (!type || m.type === type)
        && (!from || dayKey(m.date) >= from) && (!to || dayKey(m.date) <= to)
        && (!q || `${db.find('products', m.productId)?.name || m.productName} ${m.reference}`.toLowerCase().includes(q)))
        .sort((a, b) => b.date.localeCompare(a.date));
      if (!list.length) { $('#list').innerHTML = ui.state('empty', 'Belum ada pergerakan', 'Tidak ada data untuk filter ini.'); paintIcons(); return; }
      const result = paged(list, current, movementHead, movementRow);
      current = result.at;
      $('#list').innerHTML = result.html;
    }
    $$('.filters .input').forEach((el) => el.addEventListener('input', () => { current = 1; render(); }));
    $('#clear').onclick = () => { $$('.filters .input').forEach((el) => { el.value = ''; }); current = 1; render(); };
    document.addEventListener('click', (e) => { const to = e.target.closest('[data-page-to]'); if (to) { current = Number(to.dataset.pageTo); render(); } });
    document.addEventListener('nadi:change', render);
    render();
  }

  /* --- Kategori --- */
  function categories() {
    function render() {
      const q = $('#q').value.trim().toLowerCase();
      const list = db.all('categories').filter((c) => c.name.toLowerCase().includes(q));
      $('#list').innerHTML = list.length ? list.map((c) => `<article class="card category">
        <span class="thumb">${icon(c.icon || 'tag')}</span>
        <a href="products.html?category=${c.id}"><h3>${escape(c.name)}</h3><small>${db.all('products').filter((p) => p.categoryId === c.id).length} produk</small></a>
        <button type="button" class="icon-btn" data-owner data-edit="${c.id}" aria-label="Edit kategori ${escape(c.name)}">${icon('pencil')}</button>
        <button type="button" class="icon-btn" data-owner data-remove="${c.id}" aria-label="Hapus kategori ${escape(c.name)}">${icon('trash-2')}</button></article>`).join('')
        : ui.state('empty', 'Kategori tidak ditemukan', 'Coba kata kunci lain atau tambah kategori.');
      paintIcons();
    }
    function edit(id) {
      ui.form({
        title: id ? 'Edit kategori' : 'Tambah kategori',
        fields: [{ name: 'name', label: 'Nama kategori', required: true, value: id ? db.find('categories', id).name : '' }],
        onSave: async ({ name }) => { await db.saveCategory(name, id); ui.toast('Kategori disimpan.'); },
      });
    }
    async function remove(id) {
      const c = db.find('categories', id);
      const count = db.all('products').filter((p) => p.categoryId === id).length;
      if (count) {
        const go = await ui.modal({ title: 'Kategori masih dipakai', message: `${c.name} berisi ${count} produk. Pindahkan produknya ke kategori lain terlebih dahulu.`, confirmText: 'Lihat produk', cancelText: 'Tutup' });
        if (go) location.href = `products.html?category=${id}`;
        return;
      }
      if (await ui.modal({ title: `Hapus kategori ${c.name}?`, message: 'Tindakan ini tidak bisa dibatalkan.', confirmText: 'Hapus', variant: 'danger' })) {
        try { await db.deleteCategory(id); ui.toast('Kategori dihapus.'); }
        catch (error) { ui.toast(error.message, 'error'); }
      }
    }
    $('#q').addEventListener('input', render);
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-add-category]')) edit();
      const editBtn = e.target.closest('[data-edit]');
      if (editBtn) edit(editBtn.dataset.edit);
      const removeBtn = e.target.closest('[data-remove]');
      if (removeBtn) remove(removeBtn.dataset.remove);
    });
    document.addEventListener('nadi:change', render);
    render();
  }

  /* --- Tambah / Edit Produk --- */
  function productForm() {
    const form = $('#product-form');
    const id = page === 'edit-product' ? params.get('id') : null;
    const product = id ? db.find('products', id) : null;
    if (page === 'edit-product' && !product) {
      form.hidden = true;
      $('#missing').innerHTML = ui.state('error', 'Produk tidak ditemukan', 'Produk mungkin sudah dihapus.');
      return;
    }
    const staff = !NADI.auth.isOwner();
    if (staff && page === 'add-product') {
      document.body.dataset.title = 'Ajukan Produk';
      form.insertAdjacentHTML('afterbegin', '<p class="note span-2">Produk yang Anda ajukan baru masuk ke inventori setelah disetujui owner.</p>');
      $('button[type=submit]', form).textContent = 'Kirim ke Owner';
    }
    const el = form.elements;
    let image = product?.image || '';
    let dirty = false;
    if (!db.all('categories').length) {
      form.insertAdjacentHTML('afterbegin', '<p class="note span-2">Belum ada kategori produk. Buat dulu di halaman <a href="categories.html">Kategori Produk</a>.</p>');
    }
    el.categoryId.innerHTML = options([['', 'Pilih kategori'], ...db.all('categories').map((c) => [c.id, c.name])], product?.categoryId || '');
    if (product) {
      ['name', 'sku', 'unit', 'supplier', 'buyPrice', 'sellPrice', 'stock', 'minStock', 'description'].forEach((k) => { el[k].value = product[k]; });
      el.stock.disabled = true;
      el.stock.closest('.field').insertAdjacentHTML('beforeend', '<span class="field__hint">Ubah stok lewat tombol Ubah Stok di halaman detail.</span>');
    }
    const preview = () => {
      $('#preview').innerHTML = image ? `<img src="${image}" alt="Pratinjau gambar">` : icon('image');
      $('#remove-image').hidden = !image;
      paintIcons();
    };
    preview();

    /* Perkecil gambar agar ringan disimpan di database. */
    $('#image').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      const fail = () => { ui.toast('File bukan gambar yang bisa dibaca.', 'error'); e.target.value = ''; };
      reader.onerror = fail;
      reader.onload = () => {
        const img = new Image();
        img.onerror = fail;
        img.onload = () => {
          const scale = Math.min(1, 320 / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          image = canvas.toDataURL('image/jpeg', .8);
          dirty = true;
          preview();
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
    $('#remove-image').onclick = () => { image = ''; $('#image').value = ''; dirty = true; preview(); };

    const setError = (name, message) => {
      const field = el[name].closest('.field');
      field.classList.toggle('field--invalid', !!message);
      $('.field__error', field).textContent = message;
    };
    form.addEventListener('input', (e) => { dirty = true; if (e.target.name) setError(e.target.name, ''); });
    window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const values = { image };
      let firstInvalid = null;
      ['name', 'sku', 'categoryId', 'unit', 'supplier', 'buyPrice', 'sellPrice', 'stock', 'minStock', 'description'].forEach((name) => {
        const input = el[name];
        const raw = input.value.trim();
        const isNumber = input.type === 'number';
        let message = '';
        if (input.required && !input.disabled && !raw) message = input.validity.badInput ? 'Isi angka yang valid.' : 'Wajib diisi.';
        else if (isNumber && !input.disabled && (!Number.isInteger(Number(raw)) || Number(raw) < 0)) message = 'Isi bilangan bulat 0 atau lebih.';
        setError(name, message);
        if (message && !firstInvalid) firstInvalid = input;
        values[name] = isNumber ? Number(raw) : raw;
      });
      if (firstInvalid) { firstInvalid.focus(); return; }
      if (values.sellPrice < values.buyPrice) {
        const ok = await ui.modal({ title: 'Harga jual di bawah harga beli', message: 'Produk ini akan dijual rugi. Tetap simpan?', confirmText: 'Tetap simpan' });
        if (!ok) return;
      }
      try {
        if (staff) {
          await db.proposeProduct(values);
          dirty = false;
          location.href = 'approvals.html?sent=1';
          return;
        }
        const saved = await db.saveProduct(values, id);
        dirty = false;
        location.href = `product-detail.html?id=${saved.id}&saved=1`;
      } catch (error) {
        const box = $('.form-error', form);
        box.textContent = error.message; box.hidden = false;
        if (error.message.startsWith('SKU')) { setError('sku', error.message); el.sku.focus(); }
      }
    });
  }

  /* --- Detail Produk --- */
  function productDetail() {
    const id = params.get('id');
    let chart, movementLimit = 5, salesLimit = 5;

    /* 6 minggu terakhir (7 hari per minggu), berakhir hari ini. */
    function weekly() {
      return Array.from({ length: 6 }, (_, i) => {
        const start = (5 - i) * 7 + 6, end = (5 - i) * 7;
        return { label: `M${i + 1}`, range: `${dateShort(toISO(addDays(now(), -start)))} – ${dateShort(toISO(addDays(now(), -end)))}`, qty: S.soldQty(id, 7, end) };
      });
    }
    function drawChart(unit) {
      chart?.destroy();
      const canvas = $('#weekly-chart');
      if (!window.Chart) { canvas.parentElement.innerHTML = ui.state('error', 'Grafik gagal dimuat', 'File Chart.js tidak ditemukan.'); return; }
      const data = weekly();
      chart = new Chart(canvas, {
        type: 'bar',
        data: { labels: data.map((w) => w.label), datasets: [{ data: data.map((w) => w.qty), backgroundColor: '#27867F', borderRadius: 4, maxBarThickness: 40 }] },
        options: { responsive: true, maintainAspectRatio: false, animation: false, layout: { padding: { top: 16 } },
          plugins: { legend: { display: false }, tooltip: { callbacks: { title: (c) => data[c[0].dataIndex].range, label: (c) => `${c.raw} ${unit}` } } },
          scales: { x: { grid: { display: false }, border: { display: false } }, y: { display: false, beginAtZero: true } } },
        plugins: [{ id: 'labels', afterDatasetsDraw(c) {
          c.ctx.save(); c.ctx.font = '600 10px Inter, sans-serif'; c.ctx.fillStyle = '#64748B'; c.ctx.textAlign = 'center';
          c.getDatasetMeta(0).data.forEach((bar, i) => c.ctx.fillText(data[i].qty, bar.x, bar.y - 5));
          c.ctx.restore();
        } }],
      });
    }

    function render() {
      const p = db.find('products', id);
      if (!p) { $('#detail').innerHTML = ui.state('error', 'Produk tidak ditemukan', 'Produk mungkin sudah dihapus.'); paintIcons(); return; }
      const unit = escape(p.unit);
      const sold = S.soldQty(id, 30), previous = S.soldQty(id, 30, 30), change = S.change(sold, previous);
      const sales = S.invoicesBetween(S.daysAgo(3650), S.daysAgo(0)).flatMap((inv) => inv.items.filter((l) => l.productId === id).map((l) => ({ inv, l }))).sort((a, b) => b.inv.date.localeCompare(a.inv.date));
      const month = sales.filter((s) => dayKey(s.inv.date) >= S.daysAgo(29));
      const income = month.reduce((sum, s) => sum + s.l.qty * s.l.price, 0);
      const owner = NADI.auth.isOwner();
      const margin = owner ? p.sellPrice - p.buyPrice : 0;
      const moves = db.all('stockMovements').filter((m) => m.productId === id).sort((a, b) => b.date.localeCompare(a.date));
      const status = S.status(p);
      const pending = S.pendingFor(id);
      const stat = (label, value, note, warn) => `<article class="card"><p class="stat__label">${label}</p><p class="stat__value">${value}</p><p class="stat__note${warn ? ' stat__note--warning' : ''}">${note}</p></article>`;

      let ai = '';
      if (status !== 'Tersedia' || pending) {
        const cover = S.daysOfCover(p);
        const item = pending?.items.find((i) => i.productId === id);
        const qty = item ? item.recommendedQty : S.suggestQty(p);
        const forecast = p.stock === 0 ? 'Stok sudah habis.' : Number.isFinite(cover) ? `Stok diperkirakan habis dalam ±${Math.round(cover)} hari.` : 'Stok di bawah batas minimum.';
        ai = `<section class="ai-panel"><p class="ai-panel__label">REKOMENDASI STOK AI</p>
          <p>${forecast} NADI menyarankan membeli ${qty} ${unit}${owner ? ` (estimasi ${rupiah(qty * (item ? item.unitCost : p.buyPrice))})` : ''}.</p>
          <button type="button" class="btn" data-review>${pending ? 'Tinjau Persetujuan' : 'Buat Rekomendasi'}</button></section>`;
      }

      $('#detail').innerHTML = `
        <div class="detail-head">${thumb(p, true)}
          <div class="detail-head__name"><h2>${escape(p.name)}</h2><span class="badge badge--${badge[status]}">${status}</span></div>
          <a class="btn" data-owner href="edit-product.html?id=${p.id}">Edit Produk</a>
          <button type="button" class="btn btn--danger" data-owner data-delete>Hapus</button>
          <button type="button" class="btn btn--primary" data-stock>Ubah Stok</button></div>
        <section class="stats4">
          ${stat('Stok Saat Ini', `${number(p.stock)} ${unit}`, `Minimum ${p.minStock}`, status !== 'Tersedia')}
          ${stat('Terjual 30 Hari', `${number(sold)} ${unit}`, change === null ? 'Belum ada pembanding' : `${change >= 0 ? '+' : ''}${Math.round(change)}% dari sebelumnya`, change < 0)}
          ${owner ? stat('Pendapatan 30 Hari', rupiah(income), `${number(month.length)} transaksi`) : ''}
          ${owner ? stat(`Margin per ${unit}`, rupiah(margin), p.sellPrice ? `${Math.round(margin / p.sellPrice * 100)}% dari harga jual` : '-', margin < 0) : ''}
        </section>
        <div class="two">
          <section class="card"><h3 class="card__title">Informasi Produk</h3><dl class="info">
            ${[['SKU', escape(p.sku)], ['Kategori', escape(categoryName(p.categoryId))], ...(owner ? [['Harga beli', rupiah(p.buyPrice)]] : []), ['Harga jual', rupiah(p.sellPrice)], ['Supplier', escape(p.supplier || '-')], ['Deskripsi', escape(p.description || '-')]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
          </dl></section>
          <section class="card"><h3 class="card__title">Performa Penjualan (${unit} per minggu)</h3><div class="chart"><canvas id="weekly-chart" role="img" aria-label="Grafik penjualan mingguan"></canvas></div></section>
        </div>
        ${ai}
        <section><h3 class="section-title">Riwayat Pergerakan Stok</h3>
          ${moves.length ? table(movementHead, moves.slice(0, movementLimit).map(movementRow).join('')) : ui.state('empty', 'Belum ada pergerakan', 'Perubahan stok akan muncul di sini.')}
          ${moves.length > movementLimit ? `<div class="pager"><button type="button" class="btn" data-more="moves">Tampilkan lebih banyak</button></div>` : ''}</section>
        <section><h3 class="section-title">Riwayat Penjualan</h3>
          ${sales.length ? table([['Invoice'], ['Tanggal'], ['Jumlah', 'num'], ...(owner ? [['Total', 'num']] : [])], sales.slice(0, salesLimit).map(({ inv, l }) => `<tr><td data-label="Invoice"><a href="invoice-detail.html?id=${inv.id}">${inv.number}</a></td><td data-label="Tanggal">${date(inv.date)}</td><td data-label="Jumlah" class="num">${l.qty}</td>${owner ? `<td data-label="Total" class="num">${rupiah(l.qty * l.price)}</td>` : ''}</tr>`).join('')) : ui.state('empty', 'Belum ada penjualan', 'Penjualan dari invoice akan muncul di sini.')}
          ${sales.length > salesLimit ? `<div class="pager"><button type="button" class="btn" data-more="sales">Tampilkan lebih banyak</button></div>` : ''}</section>`;
      paintIcons();
      drawChart(p.unit);
    }

    document.addEventListener('click', async (e) => {
      if (e.target.closest('[data-stock]')) changeStock(id);
      if (e.target.closest('[data-delete]') && await confirmDelete(id)) location.href = 'products.html';
      if (e.target.closest('[data-review]')) { if (S.pendingFor(id)) NADI.recommend.showRecommendations(); else NADI.recommend.reorder(id); }
      const more = e.target.closest('[data-more]');
      if (more) { if (more.dataset.more === 'moves') movementLimit += 10; else salesLimit += 10; render(); }
    });
    document.addEventListener('nadi:change', render);
    render();
    if (params.get('saved')) {
      ui.toast('Produk disimpan.');
      history.replaceState(null, '', `?id=${id}`);
    }
  }

  ({ products, 'stock-movements': movements, categories, 'add-product': productForm, 'edit-product': productForm, 'product-detail': productDetail })[page]?.();
  paintIcons();
});
