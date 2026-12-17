/* Helper umum: format, tanggal, DOM. */
window.NADI = window.NADI || {};

NADI.config = {
  /* "Hari ini" mengikuti jam asli komputer/server (data contoh tersimpan bertanggal lampau). */
  demoDate: null,
};

NADI.utils = (() => {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const MONTHS_FULL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const pad = (n) => String(n).padStart(2, '0');

  /* Waktu aplikasi: jam komputer. (Bila NADI.config.demoDate diisi, dipakai sebagai tanggal demo.) */
  function now() {
    const real = new Date();
    if (!NADI.config.demoDate) return real;
    const [y, m, d] = NADI.config.demoDate.split('-').map(Number);
    return new Date(y, m - 1, d, real.getHours(), real.getMinutes(), real.getSeconds());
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
  const ROLE_LABEL = { owner: 'Owner', employee: 'Karyawan' };

  return { ROLE_LABEL, MONTHS, now, toISO, dayKey, addDays, pad, rupiah, number, date, dateShort, dateLong, dateHeader, escape, $, $$, icon, paintIcons };
})();
