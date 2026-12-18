/* Cache data toko di memori browser. Sumber kebenaran data adalah server (MySQL).
   - Membaca: sinkron dari cache. Cache diisi sekali setelah login lewat GET /api/data (lihat auth.js).
   - Menulis: panggil API server. Setiap respons berisi snapshot terbaru satu toko, sehingga cache
     langsung diganti dan halaman menggambar ulang lewat event 'nadi:change'.
   - Tidak ada data bisnis yang disimpan di localStorage. */
window.NADI = window.NADI || {};

NADI.db = (() => {
  const DEFAULT_PREFS = { urgentDays: 5, coverWeeks: 4, showInsight: true, stockAlerts: true, animate: true };

  const empty = () => ({
    users: [],
    business: { code: '', name: '', owner: '', phone: '', address: '', ai: { ...DEFAULT_PREFS } },
    products: [],
    categories: [],
    invoices: [],
    sales: [],
    stockMovements: [],
    approvals: [],
    purchaseOrders: [],
    notifications: [],
    activities: [],
    chatHistory: [],
  });

  let cache = empty();

  /* Mengganti seluruh cache dengan snapshot dari server, lalu memberi tahu halaman agar menggambar ulang. */
  function set(data) {
    if (!data) return;
    const base = empty();
    cache = {
      ...base,
      ...data,
      business: { ...base.business, ...(data.business || {}), ai: { ...DEFAULT_PREFS, ...(data.business?.ai || {}) } },
    };
    document.dispatchEvent(new CustomEvent('nadi:change'));
  }

  /* Dipanggil sekali oleh auth.js sebelum halaman dirender (khusus halaman aplikasi yang sudah login). */
  async function fetchData() {
    const res = await NADI.api.get('/api/data');
    set(res.data);
    return cache;
  }

  /* Mengirim perubahan ke server; snapshot baru dari respons langsung mengisi cache. */
  async function send(method, url, body) {
    const res = method === 'del' ? await NADI.api.del(url) : await NADI.api[method](url, body);
    set(res.data);
    return res;
  }

  const load = () => cache;
  const all = (name) => cache[name] || [];
  const find = (name, id) => all(name).find((r) => r.id === id) || null;
  const currentUser = () => NADI.auth?.user() || null;
  const enc = encodeURIComponent;

  /* --- Pengaturan toko, akun, preferensi AI --- */
  const updateProfile = (values) => send('put', '/api/data/toko/profile', values);
  const updatePreferences = (values) => send('put', '/api/data/preferences', values);
  const regenerateShopCode = async () => (await send('post', '/api/data/toko/shop-code')).code;
  async function updateAccount(values) {
    const res = await send('put', '/api/data/account', values);
    if (NADI.auth) await NADI.auth.refresh().catch(() => {});
    return res;
  }

  /* --- Tim (owner) --- */
  const approveMember = (id) => send('post', `/api/team/${enc(id)}/approve`);
  const rejectMember = (id) => send('post', `/api/team/${enc(id)}/reject`);
  const setMemberActive = (id, active) => send('patch', `/api/team/${enc(id)}`, { active: !!active });
  const resetMemberPassword = async (id) => (await send('post', `/api/team/${enc(id)}/reset-password`)).tempPassword;

  /* --- Kategori & produk --- */
  const saveCategory = async (name, id) => (await send(id ? 'put' : 'post', id ? `/api/categories/${enc(id)}` : '/api/categories', { name })).id;
  const deleteCategory = (id) => send('del', `/api/categories/${enc(id)}`);
  const saveProduct = async (values, id) => (await send(id ? 'put' : 'post', id ? `/api/products/${enc(id)}` : '/api/products', values)).product;
  const deleteProduct = (id) => send('del', `/api/products/${enc(id)}`);
  const adjustStock = (productId, qty, type, reference) => send('post', `/api/products/${enc(productId)}/stock`, { qty, type, reference });
  /* Karyawan mengajukan produk baru; produk baru dibuat setelah owner menyetujui (lewat decideApproval). */
  const proposeProduct = (values) => send('post', '/api/approvals/product', values);

  /* --- Invoice --- */
  const createInvoice = async (payload) => (await send('post', '/api/invoices', payload)).invoice;
  const setInvoiceStatus = (id, status) => send('patch', `/api/invoices/${enc(id)}`, { status });
  const cancelInvoice = (id) => send('post', `/api/invoices/${enc(id)}/cancel`);

  /* --- Persetujuan (draf Pending dari tombol Pesan Ulang / chat; keputusan hanya owner) --- */
  const createRecommendation = (productId) => send('post', '/api/approvals/recommendation', { productId });
  const submitRecommendation = async (items, explanation) => {
    const res = await send('post', '/api/approvals', { items, explanation });
    return { id: res.approval.approvalId };
  };
  const decideApproval = (id, status, reason = '') => send('post', `/api/approvals/${enc(id)}/decide`, { status, reason });

  /* --- Purchase Order (dibuat setelah Approved; kontak pemasok & pengiriman hanya owner) --- */
  const createPurchaseOrders = (approvalId) => send('post', `/api/approvals/${enc(approvalId)}/purchase-orders`);
  const saveSupplier = (poId, values) => send('put', `/api/purchase-orders/${enc(poId)}/supplier`, values);
  const sendPurchaseOrder = (poId, method) => send('post', `/api/purchase-orders/${enc(poId)}/send`, { method });

  /* --- Notifikasi --- */
  const markNotification = (id, read) => send('patch', `/api/notifications/${enc(id)}`, { read: !!read });
  const markAllNotificationsRead = () => send('post', '/api/notifications/read-all');
  const removeNotification = (id) => send('del', `/api/notifications/${enc(id)}`);

  /* --- Riwayat percakapan AI milik pengguna yang sedang masuk --- */
  const createChat = async (payload) => (await send('post', '/api/chats', payload)).id;
  const addChatMessage = async (chatId, message) => (await send('post', `/api/chats/${enc(chatId)}/messages`, message)).urutan;
  /* Minta agen AI (server) menjawab pertanyaan terakhir di percakapan; balasan disimpan server. */
  const respondChat = (chatId) => send('post', '/api/agent/respond', { chatId });
  const setChatApproval = (chatId, urutan, approvalId) => send('patch', `/api/chats/${enc(chatId)}/messages/${enc(urutan)}`, { approvalId });
  const deleteChat = (chatId) => send('del', `/api/chats/${enc(chatId)}`);

  const clear = () => { cache = empty(); };

  return {
    DEFAULT_PREFS, fetchData, clear, load, all, find, currentUser,
    updateProfile, updatePreferences, regenerateShopCode, updateAccount,
    approveMember, rejectMember, setMemberActive, resetMemberPassword,
    saveCategory, deleteCategory, saveProduct, deleteProduct, adjustStock, proposeProduct,
    createInvoice, setInvoiceStatus, cancelInvoice,
    createRecommendation, submitRecommendation, decideApproval,
    createPurchaseOrders, saveSupplier, sendPurchaseOrder,
    markNotification, markAllNotificationsRead, removeNotification,
    createChat, addChatMessage, respondChat, setChatApproval, deleteChat,
  };
})();

/* Perhitungan turunan di browser: semua statistik berasal dari cache yang sama (data dari server). */
NADI.stats = (() => {
  const { now, addDays, toISO, dayKey } = NADI.utils;
  const db = NADI.db;

  const prefs = () => ({ ...db.DEFAULT_PREFS, ...db.load().business.ai });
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
  /* Omzet bulanan hanya dihitung untuk owner; karyawan menerima angka nol (tidak dipakai di tampilannya). */
  function monthlyRevenue() {
    if (!NADI.auth?.isOwner()) return [];
    const current = dayKey(toISO(now())).slice(0, 7);
    const sales = db.all('sales');
    const months = [...new Set(sales.map((s) => s.month).concat(current))].sort();
    return months.map((month) => {
      const summary = sales.find((s) => s.month === month);
      const value = summary && summary.revenue != null ? summary.revenue : revenue(invoicesBetween(`${month}-01`, `${month}-31`));
      return { month, revenue: value };
    });
  }
  /* Notifikasi sudah disaring server sesuai peran pengguna yang masuk. */
  const myNotifications = () => db.all('notifications');
  const pendingApprovals = () => db.all('approvals').filter((a) => a.status === 'Pending');
  const approvalCost = (a) => a.items.reduce((s, i) => s + i.recommendedQty * (i.unitCost || 0), 0);

  return { status, lowStock, outOfStock, totalStock, invoicesBetween, revenue, daysAgo, soldQty, daysOfCover, urgent, monthToDate, bestSeller, monthlyRevenue, pendingApprovals, myNotifications, approvalCost, suggestQty, pendingFor, change, prefs };
})();
