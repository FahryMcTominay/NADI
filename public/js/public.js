/* Landing page, masuk, pendaftaran (verifikasi email OTP), lupa sandi, dan reset sandi.
   Semua keputusan keamanan (cek email, kode OTP, sandi) dilakukan server; di sini hanya validasi bentuk isian. */
NADI.ready.then(() => {
  const { $, $$, paintIcons } = NADI.utils;
  const auth = NADI.auth;
  const page = document.body.dataset.page;
  const params = new URLSearchParams(location.search);
  const form = $('#form');
  paintIcons();

  const OTP_KEY = 'nadi_otp'; /* { email, tujuan: 'register'|'reset', sentAt } */
  const RESET_KEY = 'nadi_reset'; /* { email, kode } setelah kode reset dicek benar */
  const readStore = (key) => { try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { return null; } };
  const writeStore = (key, value) => sessionStorage.setItem(key, JSON.stringify(value));

  const rules = {
    required: (v) => (v ? '' : 'Wajib diisi.'),
    email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Email tidak valid.'),
    password: (v) => (v.length >= 8 && /[a-z]/i.test(v) && /\d/.test(v) ? '' : 'Minimal 8 karakter, berisi huruf dan angka.'),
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

  const PAGES = {
    landing() {
      /* Angka di halaman depan adalah jumlah total di database (tanpa data bisnis), jadi bisa dilihat tanpa login. */
      NADI.api.get('/api/public/stats').then((res) => {
        const st = { products: res.products, invoices: res.invoices };
        $$('[data-stat]').forEach((el) => { el.textContent = NADI.utils.number(st[el.dataset.stat] ?? 0); });
      }).catch(() => { /* angka tetap "-" bila server tidak bisa dihubungi */ });
      if (!auth.user()) return;
      $('#hero-start').href = 'dashboard.html';
      $('#hero-start').textContent = 'Buka Dasbor';
      $('#signin').textContent = 'Buka Aplikasi'; $('#signin').href = 'dashboard.html';
      $('#start').hidden = true;
    },

    login() {
      if (params.get('pending')) NADI.ui.toast('Pendaftaran terkirim. Tunggu persetujuan owner sebelum masuk.');
      if (params.get('reset')) NADI.ui.toast('Kata sandi berhasil diubah. Silakan masuk dengan kata sandi baru.');
      handle({ email: rules.email, password: rules.required }, async ({ email, password, remember }) => {
        await auth.login(email, password, remember);
        location.href = auth.safeNext(params.get('next'));
      });
    },

    register() {
      const businessField = $('#f-business');
      const codeField = $('#f-code');
      const intro = $('#intro');
      const syncRole = () => {
        const role = form.elements.role.value;
        businessField.hidden = role !== 'owner';
        codeField.hidden = role !== 'employee';
        intro.textContent = role === 'owner'
          ? 'Buat toko baru. Anda akan mendapat kode toko untuk mengundang karyawan.'
          : 'Masukkan kode toko dari owner. Akun aktif setelah owner menyetujui.';
      };
      syncRole();
      $$('input[name="role"]', form).forEach((el) => el.addEventListener('change', () => {
        syncRole();
        $$('.field--invalid', form).forEach((f) => { f.classList.remove('field--invalid'); $('.field__error', f).textContent = ''; });
        $('.form-error').hidden = true;
      }));
      handle({
        name: (v) => (v.length >= 2 ? '' : 'Nama minimal 2 karakter.'),
        business: (v, all) => (all.role === 'owner' && v.length < 2 ? 'Nama bisnis minimal 2 karakter.' : ''),
        shopCode: (v, all) => (all.role === 'employee' && !v ? 'Kode toko wajib diisi.' : ''),
        email: rules.email,
        password: rules.password,
        confirm: (v, all) => (v === all.password ? '' : 'Konfirmasi tidak sama.'),
      }, async ({ name, email, password, role, business, shopCode }) => {
        const body = role === 'owner'
          ? { name, email, password, role, business }
          : { name, email, password, role, shopCode };
        const res = await NADI.api.post('/api/auth/register/start', body);
        writeStore(OTP_KEY, { email: res.email, tujuan: 'register', sentAt: Date.now() });
        location.href = 'otp.html';
      });
    },

    'forgot-password'() {
      handle({ email: rules.email }, async ({ email }) => {
        const res = await NADI.api.post('/api/auth/reset/start', { email });
        writeStore(OTP_KEY, { email: res.email, tujuan: 'reset', sentAt: Date.now() });
        location.href = 'otp.html';
      });
    },

    otp() {
      const state = readStore(OTP_KEY);
      if (!state?.email || !['register', 'reset'].includes(state.tujuan)) { location.replace('login.html'); return; }

      $('#intro').textContent = state.tujuan === 'register'
        ? `Masukkan 6 digit kode yang dikirim ke ${state.email}. Kode berlaku 5 menit.`
        : `Jika email ${state.email} terdaftar dan aktif, kode verifikasi sudah dikirim ke sana. Masukkan 6 digit kode tersebut.`;

      const boxes = $$('.otp input', form);
      const resend = $('#resend');
      const button = $('button[type="submit"]', form);
      const codeOf = () => boxes.map((b) => b.value.replace(/\D/g, '')).join('');
      form.addEventListener('input', () => { $('.form-error').hidden = true; });

      boxes.forEach((box, i) => {
        box.addEventListener('input', () => {
          box.value = box.value.replace(/\D/g, '').slice(-1);
          if (box.value && i < boxes.length - 1) boxes[i + 1].focus();
        });
        box.addEventListener('keydown', (e) => {
          if (e.key === 'Backspace' && !box.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ''; e.preventDefault(); }
          else if (e.key === 'ArrowLeft' && i > 0) boxes[i - 1].focus();
          else if (e.key === 'ArrowRight' && i < boxes.length - 1) boxes[i + 1].focus();
        });
        box.addEventListener('paste', (e) => {
          const digits = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6);
          if (!digits) return;
          e.preventDefault();
          digits.split('').forEach((d, j) => { if (boxes[j]) boxes[j].value = d; });
          boxes[Math.min(digits.length, boxes.length - 1)].focus();
        });
      });
      boxes[0]?.focus();

      /* Tombol "Kirim ulang kode" dengan jeda 30 detik (server juga membatasi permintaan beruntun). */
      const resendLabel = resend.textContent;
      let timer = null;
      function startCooldown(seconds) {
        clearInterval(timer);
        let left = Math.max(0, Math.ceil(seconds));
        const tick = () => {
          if (left <= 0) { clearInterval(timer); resend.disabled = false; resend.textContent = resendLabel; return; }
          resend.disabled = true;
          resend.textContent = `Kirim ulang dalam ${left} dtk`;
          left -= 1;
        };
        tick();
        if (left > 0) timer = setInterval(tick, 1000);
        else clearInterval(timer);
      }
      startCooldown(30 - (Date.now() - (state.sentAt || 0)) / 1000);

      resend.addEventListener('click', async () => {
        resend.disabled = true;
        try {
          const res = await NADI.api.post('/api/auth/otp/resend', { email: state.email, tujuan: state.tujuan });
          NADI.ui.toast('Kode baru telah dikirim ke email Anda.');
          state.sentAt = Date.now(); writeStore(OTP_KEY, state);
          startCooldown(res.resendAfterSeconds || 30);
        } catch (error) {
          fail(error.message);
          startCooldown(5);
        }
      });

      let busy = false;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (busy) return;
        const kode = codeOf();
        if (kode.length !== 6) {
          fail('Masukkan 6 digit kode.');
          (boxes.find((b) => !b.value) || boxes[0]).focus();
          return;
        }
        busy = true; button.disabled = true;
        try {
          if (state.tujuan === 'register') {
            const res = await NADI.api.post('/api/auth/register/verify', { email: state.email, kode });
            sessionStorage.removeItem(OTP_KEY);
            /* Karyawan menunggu persetujuan owner; owner baru langsung dapat sesi dari server. */
            location.href = res.pending ? 'login.html?pending=1' : 'dashboard.html';
            return;
          }
          const res = await NADI.api.post('/api/auth/reset/check', { email: state.email, kode });
          writeStore(RESET_KEY, { email: res.email, kode });
          sessionStorage.removeItem(OTP_KEY);
          location.href = 'reset-password.html';
        } catch (error) {
          fail(error.message);
          busy = false; button.disabled = false;
          boxes.forEach((b) => { b.value = ''; });
          boxes[0]?.focus();
        }
      });
    },

    'reset-password'() {
      const state = readStore(RESET_KEY);
      if (!state?.email || !/^\d{6}$/.test(state.kode || '')) { location.replace('forgot-password.html'); return; }
      $('#intro').textContent = `Buat kata sandi baru untuk ${state.email}. Minimal 8 karakter, berisi huruf dan angka.`;
      handle({
        password: rules.password,
        confirm: (v, all) => (v && v === all.password ? '' : 'Konfirmasi tidak sama.'),
      }, async ({ password }) => {
        await NADI.api.post('/api/auth/reset/verify', { email: state.email, kode: state.kode, password });
        sessionStorage.removeItem(RESET_KEY);
        NADI.ui.toast('Kata sandi berhasil diubah. Silakan masuk.');
        location.href = 'login.html?reset=1';
      });
    },
  };
  PAGES[page]?.();
});
