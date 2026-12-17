/* Pusat persetujuan: keputusan atas rekomendasi AI selalu di tangan pengguna. */
document.addEventListener('DOMContentLoaded', () => {
  const { $, escape, icon, paintIcons, rupiah, date, dateLong } = NADI.utils;
  const db = NADI.db, S = NADI.stats, ui = NADI.ui;
  const page = document.body.dataset.page;
  const BADGE = { Pending: 'warning', Approved: 'success', Rejected: 'danger' };
  const badge = (status) => `<span class="badge badge--${BADGE[status]}">${status}</span>`;
  const time = (iso) => iso.slice(11, 16).replace(':', '.');

  const owner = () => NADI.auth.isOwner();
  const cost = (text) => (owner() ? text : '');

  function list() {
    let filter = '';
    if (new URLSearchParams(location.search).get('sent')) { ui.toast('Pengajuan dikirim ke owner.'); history.replaceState(null, '', location.pathname); }
    function render() {
      const all = [...db.all('approvals')].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      $('#tabs').innerHTML = [['', 'Semua'], ['Pending', 'Pending'], ['Approved', 'Approved'], ['Rejected', 'Rejected']]
        .map(([value, label]) => `<button type="button" data-filter="${value}" aria-pressed="${value === filter}">${label} (${all.filter((a) => !value || a.status === value).length})</button>`).join('');
      const shown = all.filter((a) => !filter || a.status === filter);
      $('#list').innerHTML = shown.length ? shown.map((a) => `<article class="card approval-card">
        <h3>${escape(a.title)}</h3>${badge(a.status)}
        <p>${date(a.createdAt)}, ${time(a.createdAt)} · ${a.kind === 'product' ? 'Produk baru' : `${a.items.length} produk`}${owner() && a.kind !== 'product' ? ` · Estimasi ${rupiah(S.approvalCost(a))}` : ''}${a.proposedBy ? ` · diusulkan ${escape(a.proposedBy)}` : ''}</p>
        <a class="btn" href="approval-detail.html?id=${escape(a.id)}">View Details</a></article>`).join('')
        : ui.state('empty', 'Tidak ada rekomendasi', 'Rekomendasi dari AI Agent akan muncul di sini.');
      paintIcons();
    }
    $('#tabs').addEventListener('click', (e) => {
      const tab = e.target.closest('[data-filter]');
      if (tab) { filter = tab.dataset.filter; render(); }
    });
    document.addEventListener('nadi:change', render);
    render();
  }

  function productCard(a) {
    const p = a.product;
    const cat = db.find('categories', p.categoryId)?.name || '-';
    const rows = [['Nama', p.name], ['SKU', p.sku], ['Kategori', cat], ['Satuan', p.unit], ['Supplier', p.supplier || '-'], ...(owner() ? [['Harga beli', rupiah(p.buyPrice)]] : []), ['Harga jual', rupiah(p.sellPrice)], ['Stok awal', `${p.stock} ${p.unit}`], ['Stok minimum', `${p.minStock} ${p.unit}`], ['Deskripsi', p.description || '-']];
    return `<section class="card"><h3 class="card__title">Data produk yang diajukan</h3><dl class="info">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${escape(String(v))}</dd></div>`).join('')}</dl></section>`;
  }

  function detail() {
    const id = new URLSearchParams(location.search).get('id');

    function banner(a) {
      if (a.status === 'Approved') return `<div class="banner banner--approved" role="status">Disetujui oleh ${escape(a.decidedBy)}. Daftar pembelian siap diproses.<small>${date(a.decidedAt)}, ${time(a.decidedAt)} · Belum ada pesanan yang dikirim ke pemasok.</small></div>`;
      if (a.status === 'Rejected') return `<div class="banner banner--rejected" role="status">Ditolak oleh ${escape(a.decidedBy)}. Tidak ada pembelian yang dibuat.<small>${date(a.decidedAt)}, ${time(a.decidedAt)}${a.rejectReason ? ` · Alasan: ${escape(a.rejectReason)}` : ''}</small></div>`;
      return '';
    }

    function render() {
      const a = db.find('approvals', id);
      if (!a) { $('#detail').innerHTML = ui.state('error', 'Rekomendasi tidak ditemukan', 'Data mungkin sudah direset.'); paintIcons(); return; }
      const cost = (i) => i.recommendedQty * i.unitCost;
      const changed = a.status === 'Pending' && a.items.some((i) => { const p = db.find('products', i.productId); return !p || p.stock !== i.currentStock; });
      $('#detail').innerHTML = `
        <header><div class="approval-title"><h2>${escape(a.title)}</h2>${badge(a.status)}</div>
          <p class="approval-meta">${a.kind === 'product' ? `Diajukan oleh ${escape(a.proposedBy)}` : `Dibuat oleh NADI AI${a.proposedBy ? ` untuk ${escape(a.proposedBy)}` : ''}`} · ${dateLong(a.createdAt)}, ${time(a.createdAt)} WIB</p></header>
        ${banner(a)}
        ${a.kind === 'product' ? productCard(a) : ''}
        ${changed ? '<p class="form-error">Stok produk sudah berubah sejak rekomendasi ini dibuat. Periksa kembali sebelum menyetujui.</p>' : ''}
        ${a.kind === 'product' ? '' : `<div class="card item-table"><div class="table-wrap"><table class="table">
          <thead><tr><th>Product Name</th><th>Current Stock</th><th>Recommended Qty</th>${owner() ? '<th>Estimated Cost</th>' : ''}<th>AI Reasoning</th></tr></thead>
          <tbody>${a.items.map((i) => `<tr><td>${escape(i.name)}</td><td>${i.currentStock} ${escape(i.unit)}</td><td>${i.recommendedQty} ${escape(i.unit)}</td>${owner() ? `<td>${rupiah(cost(i))}</td>` : ''}<td>${escape(i.reasoning)}</td></tr>`).join('')}</tbody>
        </table></div></div>
        <div class="item-cards">${a.items.map((i) => `<article class="card item-card"><h3>${escape(i.name)}</h3><p>Stok ${i.currentStock} ${escape(i.unit)} → beli ${i.recommendedQty} ${escape(i.unit)}</p>${owner() ? `<p class="cost">Estimasi ${rupiah(cost(i))}</p>` : ''}<small>${escape(i.reasoning)}</small></article>`).join('')}</div>`}
        <div class="card">${owner() && a.kind !== 'product' ? `<div class="total-row"><span>Total estimasi biaya</span><strong>${rupiah(S.approvalCost(a))}</strong></div>` : ''}
          <p class="approval-meta">Alasan AI: ${escape(a.explanation)}</p></div>
        ${a.status === 'Pending' && !owner() ? '<p class="role-note">Hanya owner yang dapat menyetujui atau menolak rekomendasi ini.</p>' : ''}
        ${a.status === 'Pending' && owner() ? '<div class="decision"><button type="button" class="btn btn--primary" data-decide="Approved">Approve</button><button type="button" class="btn btn--danger" data-decide="Rejected">Reject</button></div>' : ''}`;
      paintIcons();
    }

    async function decide(status) {
      const a = db.find('approvals', id);
      const approve = status === 'Approved';
      const answer = await ui.modal(approve
        ? { title: a.kind === 'product' ? 'Setujui produk baru?' : 'Setujui rekomendasi?', message: a.kind === 'product' ? `${a.title} akan ditambahkan ke inventori.` : `${a.title}, estimasi ${rupiah(S.approvalCost(a))}. Persetujuan hanya mencatat keputusan Anda; tidak ada pesanan yang dikirim ke pemasok.`, confirmText: 'Approve' }
        : { title: 'Tolak rekomendasi?', message: 'Tidak ada pembelian yang dibuat.', confirmText: 'Reject', variant: 'danger', input: { label: 'Alasan (opsional)', placeholder: 'Contoh: menunggu harga turun' } });
      if (!answer) return;
      try {
        db.decideApproval(id, status, answer.value);
        ui.toast(approve ? 'Rekomendasi disetujui.' : 'Rekomendasi ditolak.');
      } catch (error) { ui.toast(error.message, 'error'); render(); }
    }

    document.addEventListener('click', (e) => {
      const button = e.target.closest('[data-decide]');
      if (button) decide(button.dataset.decide);
    });
    document.addEventListener('nadi:change', render);
    render();
  }

  (page === 'approvals' ? list : detail)();
});
