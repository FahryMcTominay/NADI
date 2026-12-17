/* Landing page dan halaman masuk.
   Pendaftaran, OTP email, dan reset sandi dipasang ke server di Tahap 2b; sementara halaman itu diberi keterangan. */
NADI.ready.then(() => {
  const { $, $$, paintIcons } = NADI.utils;
  const auth = NADI.auth;
  const page = document.body.dataset.page;
  const params = new URLSearchParams(location.search);
  const form = $('#form');
  paintIcons();

  const rules = {
    required: (v) => (v ? '' : 'Wajib diisi.'),
    email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Email tidak valid.'),
  };
  function fail(message) { const box = $('.form-error'); box.textContent = message; box.hidden = false; }

  /* Validasi di browser untuk kenyamanan; server tetap memvalidasi ulang semua masukan. */
  function handle(checks, action) {
    form.addEventListener('input', (e) => { $('.form-error').hidden = true; e.target.closest('.field')?.classList.remove('field--invalid'); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const values = {};
      $$('input[name]', form).forEach((el) => {
        if (el.type === 'radio' && !el.checked) return;
        values[el.name] = el.type === 'checkbox' ? el.checked : el.type === 'password' ? el.value : el.value.trim();
      });
      let first = null;
      Object.entries(checks).forEach(([name, rule]) => {
        const field = form.elements[name].closest('.field');
        const message = rule(values[name], values);
        field.classList.toggle('field--invalid', !!message);
        $('.field__error', field).textContent = message;
        if (message && !first) first = form.elements[name];
      });
      if (first) { first.focus(); return; }
      const button = $('button[type="submit"]', form);
      if (button) button.disabled = true;
      try { await action(values); } catch (error) { fail(error.message); } finally { if (button) button.disabled = false; }
    });
  }

  function comingSoon(message) {
    const box = $('.form-error');
    if (box) { box.textContent = message; box.hidden = false; }
    $$('input, button', form || document).forEach((el) => { el.disabled = true; });
  }

  const PAGES = {
    landing() {
      const db = NADI.db;
      const st = { products: db.all('products').length, invoices: db.all('invoices').length };
      $$('[data-stat]').forEach((el) => { el.textContent = NADI.utils.number(st[el.dataset.stat]); });
      if (!auth.user()) return;
      $('#demo').href = 'dashboard.html';
      $('#signin').textContent = 'Buka Aplikasi'; $('#signin').href = 'dashboard.html';
      $('#start').hidden = true;
    },
    login() {
      if (params.get('pending')) NADI.ui.toast('Pendaftaran terkirim. Tunggu persetujuan owner sebelum masuk.');
      handle({ email: rules.email, password: rules.required }, async ({ email, password, remember }) => {
        await auth.login(email, password, remember);
        location.href = auth.safeNext(params.get('next'));
      });
    },
    register() { comingSoon('Pendaftaran akun lewat server sedang disiapkan. Sementara gunakan akun contoh di halaman masuk.'); },
    'forgot-password'() { comingSoon('Reset kata sandi lewat email sedang disiapkan.'); },
    otp() { location.replace('login.html'); },
    'reset-password'() { location.replace('login.html'); },
  };
  PAGES[page]?.();
});
