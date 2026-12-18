/* Purchase Order: dokumen PO untuk dicetak, kontak pemasok, dan pengiriman via WhatsApp/email.
   Semua data berasal dari server (snapshot); pengiriman adalah aksi nyata yang dicatat server. */
NADI.ready.then(() => {
  const { $, escape, icon, paintIcons, rupiah, date, dateLong } = NADI.utils;
  const db = NADI.db, ui = NADI.ui;
  const id = new URLSearchParams(location.search).get('id');
  const owner = () => NADI.auth.isOwner();
  const PO_BADGE = { Draft: 'warning', Dibuka: 'muted', Terkirim: 'success' };
  const poBadge = (status) => `<span class="badge badge--${PO_BADGE[status] || 'muted'}">${escape(status)}</span>`;
  const time = (iso) => (iso ? iso.slice(11, 16).replace(':', '.') : '');

  function statusText(po) {
    if (!po.sentAt) return 'Belum dikirim.';
    if (po.method === 'whatsapp') return `Dibuka di WhatsApp ${date(po.sentAt)}, ${time(po.sentAt)} (${po.target}).`;
    if (po.method === 'email') return `Dikirim lewat email ke ${po.target} pada ${date(po.sentAt)}, ${time(po.sentAt)}.`;
    return '';
  }

  function render() {
    if (!owner()) {
      $('#detail').innerHTML = ui.state('error', 'Khusus owner', 'Purchase Order berisi harga beli sehingga hanya owner yang dapat membukanya.');
      paintIcons();
      return;
    }
    const po = db.find('purchaseOrders', id);
    if (!po) {
      $('#detail').innerHTML = ui.state('error', 'Purchase Order tidak ditemukan', 'PO mungkin milik toko lain atau sudah dihapus.');
      paintIcons();
      return;
    }
    const shop = db.load().business;
    const s = po.supplier || { name: '', phone: '', email: '' };
    const items = po.items || [];
    const table = ui.table(
      [['Produk'], ['Jumlah', 'num'], ['Harga beli', 'num'], ['Subtotal', 'num']],
      items.map((i) => `<tr><td data-label="Produk">${escape(i.name)}</td>
        <td data-label="Jumlah" class="num">${i.qty} ${escape(i.unit)}</td>
        <td data-label="Harga beli" class="num">${rupiah(i.unitCost || 0)}</td>
        <td data-label="Subtotal" class="num">${rupiah(i.subtotal)}</td></tr>`).join(''),
    );

    $('#detail').innerHTML = `
      <div class="po-actions no-print">
        <a class="btn" href="approval-detail.html?id=${escape(po.approvalId)}">Lihat Persetujuan</a>
        <button type="button" class="btn btn--primary" data-print>${icon('printer')}Cetak PO</button>
      </div>

      <article class="card sheet-po" id="sheet">
        <header>
          <div><h2>${escape(shop.name)}</h2><p class="muted">${escape(shop.address || '-')}<br>${escape(shop.phone || '-')}</p></div>
          <div class="right"><p class="po-kicker">PURCHASE ORDER</p><h2>${escape(po.number)}</h2>
            <p class="muted">${dateLong(po.createdAt)}, ${time(po.createdAt)} WIB<br>${poBadge(po.status)}</p></div>
        </header>
        <div class="po-parties">
          <div><small>Kepada (pemasok)</small><strong>${escape(s.name || 'Tanpa pemasok')}</strong>
            <span>WhatsApp: ${escape(s.phone || 'belum diisi')}</span><span>Email: ${escape(s.email || 'belum diisi')}</span></div>
          <div class="right"><small>Status pengiriman</small><span>${escape(statusText(po) || 'Belum dikirim.')}</span></div>
        </div>
        ${table}
        <div class="po-total"><span>Total estimasi</span><strong>${rupiah(po.total)}</strong></div>
        <p class="po-note">Dibuat otomatis oleh NADI setelah owner menyetujui rekomendasi${po.createdBy ? ` (${escape(po.createdBy)})` : ''}.
          Harga adalah estimasi harga beli terakhir; konfirmasi ketersediaan dan harga akhir ke pemasok.
          Stok belum berubah sampai barang datang dicatat lewat "Barang Masuk".</p>
      </article>

      <section class="card po-send no-print">
        <h3 class="card__title">Kirim ke pemasok</h3>
        <p class="muted">Lengkapi kontak pemasok dulu. Nomor WhatsApp bebas format (mis. 0812-3456-7890); email harus valid.</p>
        <form id="contact" class="po-contact" novalidate>
          <label class="field"><span class="field__label">No. WhatsApp pemasok</span>
            <input class="input" name="phone" maxlength="20" inputmode="tel" placeholder="0812-3456-7890" value="${escape(s.phone || '')}"><span class="field__error"></span></label>
          <label class="field"><span class="field__label">Email pemasok</span>
            <input class="input" name="email" type="email" maxlength="160" placeholder="pemasok@contoh.id" value="${escape(s.email || '')}"><span class="field__error"></span></label>
          <button type="submit" class="btn">${icon('save')}Simpan Kontak</button>
        </form>
        <div class="po-send__buttons">
          <button type="button" class="btn btn--primary" data-send="whatsapp">${icon('message-circle')}Kirim via WhatsApp</button>
          <button type="button" class="btn" data-send="email">${icon('mail')}Kirim via Email</button>
        </div>
        <p class="muted">WhatsApp: membuka wa.me dengan pesan PO yang sudah terisi; Anda masih menekan tombol kirim di WhatsApp. Email: dikirim langsung dari server lewat SMTP.</p>
      </section>`;
    paintIcons();
  }

  document.addEventListener('submit', async (e) => {
    if (e.target.id !== 'contact') return;
    e.preventDefault();
    const form = e.target;
    const phone = form.elements.phone.value.trim();
    const email = form.elements.email.value.trim();
    try {
      await db.saveSupplier(id, { phone, email });
      ui.toast('Kontak pemasok disimpan.');
    } catch (error) { ui.toast(error.message, 'error'); }
  });

  async function send(method) {
    const po = db.find('purchaseOrders', id);
    if (!po) return;
    const s = po.supplier || {};
    if (method === 'whatsapp') {
      if (!s.phone) { ui.toast('Isi nomor WhatsApp pemasok lalu Simpan Kontak dulu.', 'error'); return; }
      /* Jendela dibuka sinkron agar tidak diblokir popup; alamatnya diisi setelah server menjawab. */
      const win = window.open('', '_blank');
      try {
        const res = await db.sendPurchaseOrder(id, 'whatsapp');
        if (win && res.url) win.location.href = res.url;
        else if (res.url) location.href = res.url;
        ui.toast('WhatsApp dibuka dengan pesan PO siap kirim.');
      } catch (error) {
        if (win) win.close();
        ui.toast(error.message, 'error');
      }
      return;
    }
    if (!s.email) { ui.toast('Isi email pemasok lalu Simpan Kontak dulu.', 'error'); return; }
    const ok = await ui.modal({ title: 'Kirim PO lewat email?', message: `PO ${po.number} akan dikirim ke ${s.email} dari alamat email toko di server.`, confirmText: 'Kirim email' });
    if (!ok) return;
    try {
      await db.sendPurchaseOrder(id, 'email');
      ui.toast('Purchase Order dikirim lewat email.');
    } catch (error) { ui.toast(error.message, 'error'); }
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-print]')) { window.print(); return; }
    const button = e.target.closest('[data-send]');
    if (button) send(button.dataset.send);
  });
  document.addEventListener('nadi:change', render);
  render();
});
