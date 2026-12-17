/* Satu-satunya pintu ke LocalStorage. UI tidak boleh menyentuh localStorage untuk data bisnis. */
window.NADI = window.NADI || {};

NADI.db = (() => {
  const KEY = 'nadi:db';
  const VERSION = 5;
  let cache = null;
  let persistent = true;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ version: VERSION, data: cache })); persistent = true; }
    catch (e) { persistent = false; console.warn('NADI: data tidak bisa disimpan.', e); }
    document.dispatchEvent(new CustomEvent('nadi:change'));
    return persistent;
  }
  function load() {
    if (cache) return cache;
    try {
      const stored = JSON.parse(localStorage.getItem(KEY));
      if (stored && stored.version === VERSION) return (cache = stored.data);
    } catch (e) { console.warn('NADI: data rusak, memuat data contoh.', e); }
    cache = NADI.seed();
    save();
    return cache;
  }
  /* Data toko kembali ke contoh; akun tetap disimpan agar tidak terlempar keluar. */
  const reset = () => { const { users } = load(); cache = { ...NADI.seed(), users }; return save(); };

  const all = (name) => load()[name];
  const currentUser = () => NADI.auth?.user() || all('users')[0];
  const actor = () => currentUser().name;
  function requireOwner() { if (currentUser().role !== 'owner') throw new Error('Hanya owner yang dapat melakukan ini.'); }
  const find = (name, id) => all(name).find((r) => r.id === id);
  const insert = (name, record) => { all(name).unshift(record); save(); return record; };
  const append = (name, record) => { all(name).push(record); save(); return record; };
  const update = (name, id, patch) => { const r = find(name, id); if (r) { Object.assign(r, patch); save(); } return r; };
  const remove = (name, id) => { load()[name] = all(name).filter((r) => r.id !== id); save(); };

  /* Penyesuaian stok: ubah stok, catat pergerakan dan aktivitas dalam satu langkah. */
  function adjustStock(productId, qty, type, reference) {
    const product = find('products', productId);
    if (!product) throw new Error('Produk tidak ditemukan.');
    if (!Number.isInteger(qty) || qty === 0) throw new Error('Jumlah harus bilangan bulat dan bukan nol.');
    if (currentUser().role !== 'owner' && !(qty > 0 && type === 'Pembelian')) throw new Error('Karyawan hanya dapat mencatat penerimaan barang.');
    if (product.stock + qty < 0) throw new Error('Stok tidak mencukupi.');
    const { toISO, now, uid } = NADI.utils;
    const previousStock = product.stock;
    product.stock += qty;
    const date = toISO(now());
    all('stockMovements').unshift({ id: uid('MOV'), productId, date, type, qty, previousStock, newStock: product.stock, reference });
    all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'stock', title: `Stok diperbarui · ${product.name}`, detail: `${previousStock} → ${product.stock} ${product.unit}`, date });
    save();
    return product;
  }

  /* Membuat draf rekomendasi berstatus Pending. Tidak ada pembelian yang dijalankan. */
  function createRecommendation(productId) {
    const p = find('products', productId);
    if (!p) throw new Error('Produk tidak ditemukan.');
    const { toISO, now, uid, rupiah } = NADI.utils;
    const qty = NADI.stats.suggestQty(p);
    const date = toISO(now());
    const approval = {
      id: uid('APR'), title: `Restock ${p.name} ${qty} ${p.unit}`, createdAt: date, status: 'Pending', proposedBy: actor(),
      explanation: `Jumlah saran mencakup sekitar ${NADI.stats.prefs().coverWeeks} minggu penjualan dan stok minimum.`,
      items: [{ productId: p.id, name: p.name, unit: p.unit, currentStock: p.stock, recommendedQty: qty, unitCost: p.buyPrice,
        reasoning: `Stok ${p.stock} ${p.unit}, minimum ${p.minStock} ${p.unit}.` }],
    };
    all('approvals').unshift(approval);
    all('notifications').unshift({ id: uid('NTF'), title: 'Rekomendasi AI menunggu persetujuan', body: `${approval.title} · diusulkan ${actor()}`, date, read: false });
    all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'ai', title: 'Rekomendasi AI menunggu persetujuan', detail: p.name, date });
    save();
    return approval;
  }

  /* Ajukan item hasil analisis AI. Produk yang sudah menunggu persetujuan tidak diajukan dua kali. */
  function submitRecommendation(items, explanation) {
    const { toISO, now, uid, rupiah } = NADI.utils;
    const fresh = items.filter((i) => find('products', i.productId) && !NADI.stats.pendingFor(i.productId));
    if (!fresh.length) return NADI.stats.pendingFor(items[0]?.productId) || null;
    const date = toISO(now());
    const approval = { id: uid('APR'), title: fresh.length === 1 ? `Restock ${fresh[0].name}` : `Restock ${fresh.length} produk`, createdAt: date, status: 'Pending', proposedBy: actor(), explanation, items: fresh };
    all('approvals').unshift(approval);
    all('notifications').unshift({ id: uid('NTF'), title: 'Rekomendasi AI menunggu persetujuan', body: `${approval.title} · diusulkan ${actor()}`, date, read: false });
    all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'ai', title: 'Rekomendasi AI menunggu persetujuan', detail: `${fresh.length} produk`, date });
    save();
    return approval;
  }

  /* Keputusan pengguna. Menyetujui TIDAK menjalankan pembelian apa pun ke pemasok. */
  /* Karyawan mengajukan produk baru; produk baru dibuat hanya jika owner menyetujui. */
  function proposeProduct(values) {
    const { toISO, now, uid } = NADI.utils;
    const sku = values.sku.toLowerCase();
    if (all('products').some((p) => p.sku.toLowerCase() === sku)) throw new Error('SKU sudah dipakai produk lain.');
    if (all('approvals').some((a) => a.kind === 'product' && a.status === 'Pending' && a.product.sku.toLowerCase() === sku)) throw new Error('SKU ini sudah diajukan dan menunggu persetujuan.');
    const date = toISO(now());
    const approval = { id: uid('APR'), kind: 'product', title: `Produk baru: ${values.name}`, createdAt: date, status: 'Pending', proposedBy: actor(), explanation: 'Produk baru diajukan karyawan dan baru ditambahkan ke inventori setelah owner menyetujui.', items: [], product: { ...values } };
    all('approvals').unshift(approval);
    all('notifications').unshift({ id: uid('NTF'), title: `Pengajuan produk: ${values.name}`, body: `Diajukan ${actor()}, menunggu persetujuan Anda.`, date, read: false, forRole: 'owner' });
    all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'ai', title: `Produk baru diajukan · ${values.name}`, detail: values.sku, date });
    if (!save()) { all('approvals').shift(); throw new Error('Penyimpanan browser penuh. Coba gambar yang lebih kecil.'); }
    return approval;
  }

  function decideApproval(id, status, reason = '') {
    const approval = find('approvals', id);
    if (!approval) throw new Error('Rekomendasi tidak ditemukan.');
    requireOwner();
    if (approval.status !== 'Pending') throw new Error('Rekomendasi ini sudah diputuskan.');
    if (!['Approved', 'Rejected'].includes(status)) throw new Error('Status tidak dikenal.');
    const { toISO, now, uid } = NADI.utils;
    const date = toISO(now());
    const verb = status === 'Approved' ? 'disetujui' : 'ditolak';
    if (approval.kind === 'product' && status === 'Approved') writeProduct(approval.product, null, approval.proposedBy);
    Object.assign(approval, { status, decidedAt: date, decidedBy: currentUser().name, rejectReason: status === 'Rejected' ? reason : '' });
    const label = approval.kind === 'product' ? 'Produk baru' : 'Rekomendasi';
    all('notifications').unshift({ id: uid('NTF'), title: `${label} ${verb}`, body: approval.title, date, read: false });
    all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'ai', title: `${label} ${verb}`, detail: approval.title, date });
    save();
    return approval;
  }

  /* Simpan perubahan sekaligus; bila penyimpanan gagal, kembalikan seperti semula. */
  function commit(change) {
    const before = JSON.stringify(load());
    const result = change();
    if (!save()) { cache = JSON.parse(before); throw new Error('Data gagal disimpan. Penyimpanan browser penuh.'); }
    return result;
  }
  function nextInvoiceNumber(date) {
    const prefix = `INV-${date.slice(0, 4)}-${date.slice(5, 7)}${date.slice(8, 10)}-`;
    const last = all('invoices').reduce((max, i) => (i.number.startsWith(prefix) ? Math.max(max, Number(i.number.slice(prefix.length))) : max), 0);
    return prefix + String(last + 1).padStart(3, '0');
  }

  /* Penjualan: validasi semua baris dulu, lalu buat invoice dan kurangi stok. */
  function createInvoice({ customer, lines, discount, paymentMethod, status }) {
    if (!lines.length) throw new Error('Tambahkan minimal satu produk.');
    const wanted = {};
    lines.forEach(({ productId, qty }) => {
      if (!find('products', productId)) throw new Error('Pilih produk pada setiap baris.');
      if (!Number.isInteger(qty) || qty < 1) throw new Error('Jumlah setiap produk minimal 1.');
      wanted[productId] = (wanted[productId] || 0) + qty;
    });
    const items = Object.entries(wanted).map(([productId, qty]) => {
      const p = find('products', productId);
      if (qty > p.stock) throw new Error(`Stok ${p.name} hanya ${p.stock} ${p.unit}.`);
      return { productId, name: p.name, unit: p.unit, qty, price: p.sellPrice };
    });
    const subtotal = items.reduce((s, l) => s + l.qty * l.price, 0);
    if (!Number.isInteger(discount) || discount < 0 || discount > subtotal) throw new Error('Diskon harus antara 0 dan subtotal.');
    return commit(() => {
      const { toISO, now, uid, rupiah } = NADI.utils;
      const date = toISO(now());
      const number = nextInvoiceNumber(date);
      const invoice = { id: number, number, date, customer: customer || 'Pelanggan Umum', items, subtotal, discount, total: subtotal - discount, paymentMethod, status, cashier: actor() };
      all('invoices').push(invoice);
      items.forEach((l) => {
        const p = find('products', l.productId);
        const previousStock = p.stock;
        p.stock -= l.qty;
        all('stockMovements').unshift({ id: uid('MOV'), productId: p.id, date, type: 'Penjualan', qty: -l.qty, previousStock, newStock: p.stock, reference: number });
        if (NADI.stats.prefs().stockAlerts && p.stock < p.minStock && previousStock >= p.minStock) {
          all('notifications').unshift({ id: uid('NTF'), title: `${p.stock ? 'Stok menipis' : 'Stok habis'}: ${p.name}`, body: `Sisa ${p.stock} ${p.unit}.`, date, read: false });
        }
      });
      all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'sale', title: `Penjualan baru · ${number}`, detail: rupiah(invoice.total), date });
      return invoice;
    });
  }

  /* Pembatalan mengembalikan stok dan mengeluarkan invoice dari omzet. Tidak bisa diurungkan. */
  function cancelInvoice(id) {
    const invoice = find('invoices', id);
    requireOwner();
    if (!invoice || invoice.status === 'Dibatalkan') throw new Error('Invoice tidak bisa dibatalkan.');
    return commit(() => {
      const { toISO, now, uid } = NADI.utils;
      const date = toISO(now());
      invoice.status = 'Dibatalkan';
      invoice.items.forEach((l) => {
        const p = find('products', l.productId);
        if (!p) return;
        const previousStock = p.stock;
        p.stock += l.qty;
        all('stockMovements').unshift({ id: uid('MOV'), productId: p.id, date, type: 'Retur', qty: l.qty, previousStock, newStock: p.stock, reference: `Batal ${invoice.number}` });
      });
      all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'sale', title: `Invoice dibatalkan · ${invoice.number}`, detail: 'Stok dikembalikan', date });
      return invoice;
    });
  }

  /* Tambah atau ubah produk. Stok produk lama hanya boleh berubah lewat adjustStock. */
  function saveProduct(values, id) {
    requireOwner();
    return writeProduct(values, id, actor());
  }
  function writeProduct(values, id, by) {
    const { toISO, now, uid } = NADI.utils;
    const sku = values.sku.toLowerCase();
    if (all('products').some((p) => p.id !== id && p.sku.toLowerCase() === sku)) throw new Error('SKU sudah dipakai produk lain.');
    const before = JSON.stringify(cache);
    const date = toISO(now());
    let product;
    if (id) {
      product = find('products', id);
      if (!product) throw new Error('Produk tidak ditemukan.');
      const { stock, ...changes } = values;
      Object.assign(product, changes);
    } else {
      product = { id: uid('PRD'), ...values };
      all('products').unshift(product);
      if (product.stock > 0) all('stockMovements').unshift({ id: uid('MOV'), productId: product.id, date, type: 'Penyesuaian Stok', qty: product.stock, previousStock: 0, newStock: product.stock, reference: 'Stok awal produk baru' });
    }
    all('activities').unshift({ id: uid('ACT'), by, type: 'product', title: `Produk ${id ? 'diubah' : 'ditambahkan'} · ${product.name}`, detail: product.sku, date });
    if (!save()) { cache = JSON.parse(before); throw new Error('Penyimpanan browser penuh. Coba gambar yang lebih kecil.'); }
    return product;
  }

  /* Riwayat tetap disimpan dengan nama produk; invoice sudah menyimpan salinan namanya. */
  function deleteProduct(id) {
    requireOwner();
    const product = find('products', id);
    if (!product) return;
    const { toISO, now, uid } = NADI.utils;
    all('stockMovements').forEach((m) => { if (m.productId === id) m.productName = product.name; });
    all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'product', title: `Produk dihapus · ${product.name}`, detail: product.sku, date: toISO(now()) });
    remove('products', id);
  }

  function saveCategory(name, id) {
    requireOwner();
    if (all('categories').some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) throw new Error('Nama kategori sudah ada.');
    return id ? update('categories', id, { name }) : append('categories', { id: NADI.utils.uid('CAT'), name, icon: 'tag' });
  }
  function deleteCategory(id) {
    requireOwner();
    if (all('products').some((p) => p.categoryId === id)) throw new Error('Kategori masih berisi produk.');
    remove('categories', id);
  }

  /* --- Tim: karyawan bergabung dengan kode toko dan disetujui owner --- */
  const normalizeCode = (text) => String(text || '').toUpperCase().replace(/\s+/g, '');
  const shopCodeValid = (code) => normalizeCode(code) === load().business.code;
  const emailTaken = (email) => all('users').some((u) => u.email.toLowerCase() === email.trim().toLowerCase());

  /* Pendaftaran karyawan: akun dibuat berstatus pending dan belum bisa masuk. */
  function requestToJoin({ name, email, passwordHash, shopCode }) {
    if (!shopCodeValid(shopCode)) throw new Error('Kode toko tidak valid atau sudah diganti.');
    if (emailTaken(email)) throw new Error('Email sudah terdaftar.');
    const { toISO, now, uid } = NADI.utils;
    const date = toISO(now());
    const user = { id: uid('USR'), name, email: email.trim(), role: 'employee', status: 'pending', passwordHash };
    all('users').push(user);
    all('notifications').unshift({ id: uid('NTF'), title: `Permintaan bergabung: ${name}`, body: 'Menunggu persetujuan Anda di Pengaturan > Tim.', date, read: false, forRole: 'owner' });
    all('activities').unshift({ id: uid('ACT'), by: name, type: 'team', title: `Permintaan bergabung · ${name}`, detail: email.trim(), date });
    save();
    return user;
  }
  function decideMember(id, approve) {
    requireOwner();
    const member = find('users', id);
    if (!member || member.status !== 'pending') throw new Error('Permintaan tidak ditemukan.');
    const { toISO, now, uid } = NADI.utils;
    if (approve) member.status = 'active'; else load().users = all('users').filter((u) => u.id !== id);
    all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'team', title: `${approve ? 'Karyawan disetujui' : 'Permintaan ditolak'} · ${member.name}`, detail: member.email, date: toISO(now()) });
    save();
  }
  function setMemberActive(id, active) {
    requireOwner();
    const member = find('users', id);
    if (!member || member.role === 'owner' || member.status === 'pending') throw new Error('Akun tidak bisa diubah.');
    const { toISO, now, uid } = NADI.utils;
    member.status = active ? 'active' : 'inactive';
    all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'team', title: `Akun ${active ? 'diaktifkan' : 'dinonaktifkan'} · ${member.name}`, detail: member.email, date: toISO(now()) });
    save();
  }
  function resetMemberPassword(id) {
    requireOwner();
    const member = find('users', id);
    if (!member || member.role === 'owner' || member.status === 'pending') throw new Error('Akun tidak bisa diubah.');
    const { toISO, now, uid } = NADI.utils;
    const temp = NADI.utils.tempPassword();
    member.passwordHash = NADI.utils.hash(temp);
    all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'team', title: `Kata sandi direset · ${member.name}`, detail: member.email, date: toISO(now()) });
    save();
    return temp;
  }
  function regenerateShopCode() {
    requireOwner();
    const { toISO, now, uid } = NADI.utils;
    const code = NADI.utils.shopCode();
    load().business.code = code;
    all('activities').unshift({ id: uid('ACT'), by: actor(), type: 'team', title: 'Kode toko diganti', detail: 'Kode lama tidak berlaku lagi', date: toISO(now()) });
    save();
    return code;
  }

  window.addEventListener('storage', (e) => { if (e.key === KEY) { cache = null; document.dispatchEvent(new CustomEvent('nadi:change')); } });

  return { proposeProduct, currentUser, shopCodeValid, emailTaken, requestToJoin, decideMember, setMemberActive, resetMemberPassword, regenerateShopCode, load, save, reset, all, find, insert, update, remove, adjustStock, createRecommendation, submitRecommendation, decideApproval, createInvoice, cancelInvoice, saveProduct, deleteProduct, saveCategory, deleteCategory, isPersistent: () => persistent };
})();

/* Perhitungan turunan: semua statistik berasal dari data yang sama. */
NADI.stats = (() => {
  const { now, addDays, toISO, dayKey } = NADI.utils;
  const db = NADI.db;

  const DEFAULT_PREFS = { urgentDays: 5, coverWeeks: 4, showInsight: true, stockAlerts: true, animate: true };
  const prefs = () => ({ ...DEFAULT_PREFS, ...db.load().business.ai });
  const status = (p) => (p.stock <= 0 ? 'Habis' : p.stock < p.minStock ? 'Menipis' : 'Tersedia');
  const lowStock = () => db.all('products').filter((p) => status(p) === 'Menipis');
  const outOfStock = () => db.all('products').filter((p) => status(p) === 'Habis');
  const totalStock = () => db.all('products').reduce((s, p) => s + p.stock, 0);

  /* Invoice pada rentang hari (inklusif), tidak termasuk yang dibatalkan. */
  const invoicesBetween = (from, to) => db.all('invoices').filter((i) => i.status !== 'Dibatalkan' && dayKey(i.date) >= from && dayKey(i.date) <= to);
  const revenue = (list) => list.reduce((s, i) => s + i.total, 0);
  const daysAgo = (n) => dayKey(toISO(addDays(now(), -n)));

  function soldQty(productId, days = 30, offset = 0) {
    return invoicesBetween(daysAgo(days - 1 + offset), daysAgo(offset))
      .reduce((s, i) => s + i.items.filter((l) => l.productId === productId).reduce((a, l) => a + l.qty, 0), 0);
  }
  const daysOfCover = (p) => { const perDay = soldQty(p.id, 30) / 30; return perDay ? p.stock / perDay : Infinity; };
  const urgent = () => lowStock().filter((p) => Math.round(daysOfCover(p)) <= prefs().urgentDays);

  /* Saran jumlah beli: cukup untuk 4 minggu atau 2x stok minimum, kelipatan 5. */
  const suggestQty = (p) => Math.max(5, Math.ceil(Math.max(soldQty(p.id, 30) / 30 * 7 * prefs().coverWeeks, p.minStock * 2) / 5 - p.stock / 5) * 5);
  const pendingFor = (productId) => db.all('approvals').find((a) => a.status === 'Pending' && a.items.some((i) => i.productId === productId));
  /* Persen perubahan; null bila pembandingnya nol. */
  const change = (current, previous) => (previous ? (current - previous) / previous * 100 : null);

  function monthToDate(monthsBack = 0) {
    const t = now();
    const first = new Date(t.getFullYear(), t.getMonth() - monthsBack, 1);
    const last = new Date(t.getFullYear(), t.getMonth() - monthsBack, t.getDate());
    return invoicesBetween(dayKey(toISO(first)), dayKey(toISO(last)));
  }
  function bestSeller() {
    const qty = {};
    monthToDate().forEach((i) => i.items.forEach((l) => { if (db.find('products', l.productId)) qty[l.productId] = (qty[l.productId] || 0) + l.qty; }));
    const top = Object.entries(qty).sort((a, b) => b[1] - a[1])[0];
    return top ? { product: db.find('products', top[0]), qty: top[1] } : null;
  }
  function monthlyRevenue() {
    return db.all('sales').map((s) => s.month).concat(db.all('sales').some((s) => s.month === '2026-12') ? [] : ['2026-12'])
      .map((month) => {
        const summary = db.all('sales').find((s) => s.month === month);
        return { month, revenue: summary?.revenue ?? revenue(invoicesBetween(`${month}-01`, `${month}-31`)) };
      });
  }
  const myNotifications = () => { const role = db.currentUser().role; return db.all('notifications').filter((n) => !n.forRole || n.forRole === role); };
  const pendingApprovals = () => db.all('approvals').filter((a) => a.status === 'Pending');
  const approvalCost = (a) => a.items.reduce((s, i) => s + i.recommendedQty * i.unitCost, 0);

  return { status, lowStock, outOfStock, totalStock, invoicesBetween, revenue, daysAgo, soldQty, daysOfCover, urgent, monthToDate, bestSeller, monthlyRevenue, pendingApprovals, myNotifications, approvalCost, suggestQty, pendingFor, change, prefs };
})();
