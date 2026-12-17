/* Rekomendasi pembelian: dipakai Beranda dan Detail Produk. Keputusan tetap di pengguna. */
window.NADI = window.NADI || {};

NADI.recommend = (() => {
  const { escape, rupiah } = NADI.utils;
  const toApprovals = () => { location.href = `${document.body.dataset.root || ''}pages/approvals.html`; };

  /* Pesan Ulang hanya membuat/menunjukkan rekomendasi; keputusan tetap di pengguna. */
  async function reorder(id) {
    const product = NADI.db.find('products', id);
    const existing = NADI.stats.pendingFor(id);
    if (existing) {
      const ok = await NADI.ui.modal({ title: 'Sudah menunggu persetujuan', message: `${product.name} sudah ada di "${existing.title}".`, confirmText: 'Lihat persetujuan', cancelText: 'Tutup' });
      if (ok) toApprovals();
      return;
    }
    const qty = NADI.stats.suggestQty(product);
    const ok = await NADI.ui.modal({ title: 'Buat rekomendasi pembelian?', message: `${product.name}: ${qty} ${product.unit}, ${NADI.auth.isOwner() ? `estimasi ${rupiah(qty * product.buyPrice)}. Rekomendasi menunggu persetujuan Anda` : 'Rekomendasi dikirim ke owner dan menunggu persetujuannya'}, belum ada pembelian ke pemasok.`, confirmText: 'Buat rekomendasi' });
    if (!ok) return;
    try {
      await NADI.db.createRecommendation(id);
      NADI.ui.toast('Rekomendasi dibuat, menunggu persetujuan.');
    } catch (error) { NADI.ui.toast(error.message, 'error'); }
  }

  function showRecommendations() {
    const pending = NADI.stats.pendingApprovals();
    NADI.ui.panel('Rekomendasi AI', pending.length ? pending.map((a) => `
      <h3 class="card__title" style="margin-top:12px">${escape(a.title)} <span class="badge badge--warning">Pending</span></h3>
      ${a.items.map((i) => `<div class="rec-row"><span>${escape(i.name)}<small>${escape(i.reasoning)}</small></span><strong>${i.recommendedQty} ${escape(i.unit)}</strong></div>`).join('')}
      ${NADI.auth.isOwner() ? `<div class="rec-row"><strong>Total estimasi</strong><strong>${rupiah(NADI.stats.approvalCost(a))}</strong></div>` : ''}`).join('')
      + `<div class="modal__actions"><a class="btn btn--primary" href="${document.body.dataset.root || ''}pages/approvals.html">Buka Persetujuan</a></div>`
      : NADI.ui.state('empty', 'Belum ada rekomendasi', 'Gunakan Pesan Ulang pada produk yang menipis.'));
  }

  return { reorder, showRecommendations };
})();
