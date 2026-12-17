/* Autentikasi SIMULASI di browser. Bukan pengamanan: versi nyata wajib diverifikasi server. */
window.NADI = window.NADI || {};

NADI.auth = (() => {
  const KEY = 'nadi:session';
  const DEMO_PASSWORD = 'nadi1234';
  const read = (store) => { try { return JSON.parse(window[store].getItem(KEY)); } catch { return null; } };
  const session = () => read('sessionStorage') || read('localStorage');

  const byEmail = (email) => NADI.db.all('users').find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  const user = () => {
    const s = session();
    const u = s ? NADI.db.find('users', s.userId) : null;
    return u && u.status !== 'pending' && u.status !== 'inactive' ? u : null;
  };
  const isOwner = () => user()?.role === 'owner';
  /* Halaman yang tidak boleh dibuka karyawan (pada versi nyata dijaga server). */
  const OWNER_ONLY = ['edit-product', 'sales-history', 'activity-logs'];
  const can = (page) => isOwner() || !OWNER_ONLY.includes(page);
  const checkPassword = (u, password) => NADI.utils.hash(password) === (u.passwordHash || NADI.utils.hash(DEMO_PASSWORD));

  function start(userId, remember) {
    logout();
    try { (remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify({ userId })); }
    catch { throw new Error('Penyimpanan browser tidak tersedia.'); }
  }
  function login(email, password, remember) {
    const u = byEmail(email);
    if (!u || !checkPassword(u, password)) throw new Error('Email atau kata sandi salah.');
    if (u.status === 'pending') throw new Error('Akun Anda menunggu persetujuan owner. Coba lagi setelah disetujui.');
    if (u.status === 'inactive') throw new Error('Akun Anda dinonaktifkan oleh owner.');
    start(u.id, remember);
  }
  function logout() {
    try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); } catch { /* tidak ada sesi tersimpan */ }
  }

  /* Tujuan setelah login: hanya halaman aplikasi sendiri. */
  const safeNext = (next) => (/^(dashboard\.html|pages\/[a-z-]+\.html)(\?[\w=&%.-]*)?$/.test(next || '') ? next : 'dashboard.html');

  const markRole = () => { const u = user(); if (u) document.body.classList.add(`role-${u.role}`); };
  if (document.body) markRole(); else document.addEventListener('DOMContentLoaded', markRole);

  /* Halaman aplikasi (memiliki .app) wajib login. */
  if (document.querySelector('.app') && !user()) {
    const root = document.body.dataset.root || '';
    const here = `${root ? 'pages/' : ''}${location.pathname.split('/').pop()}${location.search}`;
    location.replace(`${root}login.html?next=${encodeURIComponent(here)}`);
  } else if (document.querySelector('.app') && !can(document.body.dataset.page)) {
    location.replace(`${document.body.dataset.root || ''}dashboard.html?denied=1`);
  }

  return { user, isOwner, can, byEmail, checkPassword, login, logout, start, safeNext };
})();
