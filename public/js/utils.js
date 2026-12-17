/* Helper umum: format, tanggal, DOM. */
window.NADI = window.NADI || {};

NADI.config = {
  /* Tanggal "hari ini" untuk data contoh (sama dengan mockup).
     Ganti menjadi null untuk memakai tanggal asli komputer. */
  demoDate: '2026-12-13',
};

NADI.utils = (() => {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const MONTHS_FULL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const pad = (n) => String(n).padStart(2, '0');

  /* Waktu aplikasi: tanggal demo + jam komputer (minimal 20.45 agar berada setelah data contoh). */
  function now() {
    const real = new Date();
    if (!NADI.config.demoDate) return real;
    const [y, m, d] = NADI.config.demoDate.split('-').map(Number);
    const t = new Date(y, m - 1, d, real.getHours(), real.getMinutes(), real.getSeconds());
    const floor = new Date(y, m - 1, d, 20, 45);
    return t < floor ? new Date(floor.getTime() + real.getMinutes() * 1000) : t;
  }
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const dayKey = (iso) => iso.slice(0, 10);
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

  const rupiah = (n) => (n < 0 ? '-' : '') + 'Rp ' + Math.abs(Math.round(n)).toLocaleString('id-ID');
  const number = (n) => Number(n).toLocaleString('id-ID');
  const date = (iso) => { const d = new Date(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
  const dateShort = (iso) => { const d = new Date(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const dateLong = (d) => { d = new Date(d); return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()}`; };
  const dateHeader = (d) => `${DAYS[d.getDay()].slice(0, 3)}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

  const escape = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const icon = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
  const paintIcons = () => window.lucide && lucide.createIcons();
  const uid = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  /* Sidik sederhana untuk kata sandi simulasi. BUKAN pengamanan; autentikasi asli harus di server. */
  const hash = (text) => { let h = 2166136261; for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h.toString(16); };

  const pick = (chars, n) => {
    const bytes = window.crypto ? crypto.getRandomValues(new Uint8Array(n)) : Array.from({ length: n }, () => Math.floor(Math.random() * 256));
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
  };
  /* Tanpa huruf/angka yang mudah tertukar (O/0, I/1). */
  const shopCode = () => `TANI-${pick('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6)}`;
  const tempPassword = () => `${pick('abcdefghjkmnpqrstuvwxyz', 5)}${pick('23456789', 3)}`;
  const ROLE_LABEL = { owner: 'Owner', employee: 'Karyawan' };

  return { shopCode, tempPassword, ROLE_LABEL, hash, MONTHS, now, toISO, dayKey, addDays, pad, rupiah, number, date, dateShort, dateLong, dateHeader, escape, $, $$, icon, paintIcons, uid };
})();
