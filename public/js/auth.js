/* Autentikasi: sesi divalidasi server lewat cookie HttpOnly.
   Browser hanya menyimpan data pengguna di memori (variabel `current`), bukan kata sandi atau token.
   NADI.ready selesai setelah status login diketahui DAN DOM siap; halaman menunggu ini sebelum dirender. */
window.NADI = window.NADI || {};

NADI.auth = (() => {
  /* Halaman yang tidak boleh dibuka karyawan. Server tetap memeriksa ulang peran pada setiap permintaan data. */
  const OWNER_ONLY = ['edit-product', 'sales-history', 'activity-logs', 'ai-chat'];
  let current = null;

  const user = () => current;
  const isOwner = () => current?.role === 'owner';
  const can = (page) => isOwner() || !OWNER_ONLY.includes(page);

  /* Ambil pengguna yang sedang masuk dari server (null bila belum/tidak lagi valid). */
  async function refresh() {
    const res = await NADI.api.get('/api/auth/me');
    current = res.user || null;
    return current;
  }

  async function login(email, password, remember) {
    const res = await NADI.api.post('/api/auth/login', { email, password, remember: !!remember });
    current = res.user;
    return current;
  }

  async function logout() {
    try { await NADI.api.post('/api/auth/logout'); } catch { /* sesi di memori tetap dibersihkan */ }
    current = null;
    NADI.db?.clear();
  }

  /* Tujuan setelah login: hanya halaman aplikasi sendiri. */
  const safeNext = (next) => (/^(dashboard\.html|pages\/[a-z-]+\.html)(\?[\w=&%.-]*)?$/.test(next || '') ? next : 'dashboard.html');

  const markRole = () => {
    if (!document.body) return;
    document.body.classList.remove('role-owner', 'role-employee');
    if (current) document.body.classList.add(`role-${current.role}`);
  };

  /* Halaman aplikasi (.app) wajib login dan wajib berhak atas halaman tersebut. */
  function guard() {
    if (!document.querySelector('.app')) { markRole(); return true; }
    if (!current) {
      const root = document.body.dataset.root || '';
      const here = `${root ? 'pages/' : ''}${location.pathname.split('/').pop()}${location.search}`;
      location.replace(`${root}login.html?next=${encodeURIComponent(here)}`);
      return false;
    }
    if (!can(document.body.dataset.page)) {
      location.replace(`${document.body.dataset.root || ''}dashboard.html?denied=1`);
      return false;
    }
    markRole();
    return true;
  }

  const domReady = () => (document.readyState === 'loading'
    ? new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
    : Promise.resolve());
  const never = () => new Promise(() => {});

  /* Bila guard memindahkan halaman, NADI.ready sengaja tidak pernah selesai agar halaman tidak sempat dirender.
     Untuk halaman aplikasi yang sudah login, data toko diambil dari server dulu sebelum halaman dirender. */
  async function init() {
    await domReady();
    await refresh().catch(() => { current = null; });
    if (!guard()) return never();
    if (current && document.querySelector('.app')) {
      try { await NADI.db.fetchData(); }
      catch (error) {
        if (error.status === 401) { current = null; guard(); return never(); }
        NADI.ui?.toast(error.message || 'Gagal memuat data toko. Muat ulang halaman.', 'error');
      }
    }
    return current;
  }
  NADI.ready = init();

  return { user, isOwner, can, login, logout, refresh, safeNext };
})();
