/* Landing page dan alur autentikasi (simulasi, tanpa email/SMS sungguhan). */
document.addEventListener('DOMContentLoaded', () => {
  const { $, $$, paintIcons, hash, uid, escape } = NADI.utils;
  const db = NADI.db, auth = NADI.auth;
  const page = document.body.dataset.page;
  const params = new URLSearchParams(location.search);
  const form = $('#form');
  paintIcons();
  db.load();

  /* Data sementara antar langkah (hilang saat tab ditutup). */
  const flow = {
    get: () => { try { return JSON.parse(sessionStorage.getItem('nadi:otp')); } catch { return null; } },
    set: (value) => { try { sessionStorage.setItem('nadi:otp', JSON.stringify(value)); } catch { throw new Error('Penyimpanan browser tidak tersedia.'); } },
    clear: () => { try { sessionStorage.removeItem('nadi:otp'); } catch { /* sudah kosong */ } },
  };
  const newCode = () => String(Math.floor(100000 + Math.random() * 900000));
  const issue = (data) => flow.set({ ...data, code: newCode(), sentAt: Date.now(), tries: 0, verified: false });

  const rules = {
    required: (v) => (v ? '' : 'Wajib diisi.'),
    email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Email tidak valid.'),
    password: (v) => (v.length >= 8 && /[a-z]/i.test(v) && /\d/.test(v) ? '' : 'Minimal 8 karakter, berisi huruf dan angka.'),
    confirm: (v, all) => (v && v === all.password ? '' : 'Konfirmasi tidak sama.'),
  };
  function fail(message) { const box = $('.form-error'); box.textContent = message; box.hidden = false; }

  function handle(checks, action) {
    form.addEventListener('input', (e) => { $('.form-error').hidden = true; e.target.closest('.field')?.classList.remove('field--invalid'); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const values = {};
      $$('input[name]', form).forEach((el) => { if (el.type === 'radio' && !el.checked) return;
        values[el.name] = el.type === 'checkbox' ? el.checked : el.type === 'password' ? el.value : el.value.trim(); });
      let first = null;
      Object.entries(checks).forEach(([name, rule]) => {
        const field = form.elements[name].closest('.field');
        const message = rule(values[name], values);
        field.classList.toggle('field--invalid', !!message);
        $('.field__error', field).textContent = message;
        if (message && !first) first = form.elements[name];
      });
      if (first) { first.focus(); return; }
      try { action(values); } catch (error) { fail(error.message); }
    });
  }

  const PAGES = {
    landing() {
      const st = { products: db.all('products').length, invoices: db.all('invoices').length };
      $$('[data-stat]').forEach((el) => { el.textContent = NADI.utils.number(st[el.dataset.stat]); });
      if (!auth.user()) return;
      $('#demo').href = 'dashboard.html';
      $('#signin').textContent = 'Buka Aplikasi'; $('#signin').href = 'dashboard.html';
      $('#start').hidden = true;
    },
    login() {
      if (params.get('reset')) NADI.ui.toast('Kata sandi diperbarui. Silakan masuk.');
      if (params.get('pending')) NADI.ui.toast('Pendaftaran terkirim. Tunggu persetujuan owner sebelum masuk.');
      handle({ email: rules.email, password: rules.required }, ({ email, password, remember }) => {
        auth.login(email, password, remember);
        location.href = auth.safeNext(params.get('next'));
      });
    },
    register() {
      const syncRole = () => {
        const owner = form.elements.role.value === 'owner';
        $('#f-business').hidden = !owner; $('#f-code').hidden = owner;
      };
      form.addEventListener('change', (e) => { if (e.target.name === 'role') syncRole(); });
      syncRole();
      const forRole = (role, rule) => (v, all) => (all.role === role ? rule(v, all) : '');
      handle({ name: rules.required, business: forRole('owner', rules.required), shopCode: forRole('employee', rules.required), email: rules.email, password: rules.password, confirm: rules.confirm }, ({ role, name, business, shopCode, email, password }) => {
        if (auth.byEmail(email)) throw new Error('Email sudah terdaftar. Silakan masuk.');
        if (role === 'employee' && !db.shopCodeValid(shopCode)) throw new Error('Kode toko tidak ditemukan. Minta kode terbaru ke owner.');
        issue({ purpose: 'register', role, email, name, business, shopCode, passwordHash: hash(password) });
        location.href = 'otp.html';
      });
    },
    'forgot-password'() {
      handle({ email: rules.email }, ({ email }) => {
        if (!auth.byEmail(email)) throw new Error('Email belum terdaftar.');
        issue({ purpose: 'reset', email });
        location.href = 'otp.html';
      });
    },
    otp() {
      let data = flow.get();
      if (!data) { location.replace('login.html'); return; }
      const boxes = $$('.otp input');
      const show = () => { $('#demo-code').innerHTML = `Simulasi: tidak ada email yang dikirim. Kode Anda <b>${escape(data.code)}</b> (berlaku 5 menit).`; };
      $('#intro').textContent = `Masukkan 6 digit kode untuk ${data.email}.`;
      show();
      boxes[0].focus();
      const fill = (start, text) => {
        const digits = text.replace(/\D/g, '').slice(0, 6 - start);
        [...digits].forEach((d, i) => { boxes[start + i].value = d; });
        boxes[Math.min(5, start + digits.length)].focus();
      };
      boxes.forEach((box, i) => {
        box.addEventListener('input', () => { const text = box.value; box.value = ''; fill(i, text); $('.form-error').hidden = true; });
        box.addEventListener('paste', (e) => { e.preventDefault(); fill(i, e.clipboardData.getData('text')); });
        box.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !box.value && i) boxes[i - 1].focus(); });
      });

      /* Kirim ulang dibuka setelah 30 detik. */
      const resend = $('#resend');
      const tick = () => {
        const wait = Math.ceil((data.sentAt + 30000 - Date.now()) / 1000);
        resend.disabled = wait > 0;
        resend.textContent = wait > 0 ? `Kirim ulang dalam ${wait} detik` : 'Kirim ulang kode';
      };
      tick();
      setInterval(tick, 1000);
      resend.onclick = () => { issue(data); data = flow.get(); show(); tick(); boxes.forEach((b) => { b.value = ''; }); $('.form-error').hidden = true; };

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const code = boxes.map((b) => b.value).join('');
        if (code.length < 6) return fail('Isi keenam digit.');
        if (Date.now() - data.sentAt > 5 * 60000) return fail('Kode kedaluwarsa. Kirim ulang kode.');
        if (data.tries >= 5) return fail('Terlalu banyak percobaan. Kirim ulang kode.');
        if (code !== data.code) { data.tries += 1; flow.set(data); return fail('Kode salah.'); }
        if (data.purpose === 'reset') { flow.set({ ...data, verified: true }); location.href = 'reset-password.html'; return; }
        if (auth.byEmail(data.email)) return fail('Email sudah terdaftar. Silakan masuk.');
        if (data.role === 'employee') {
          try { db.requestToJoin({ name: data.name, email: data.email, passwordHash: data.passwordHash, shopCode: data.shopCode }); }
          catch (error) { return fail(error.message); }
          flow.clear();
          location.href = 'login.html?pending=1';
          return;
        }
        const user = { id: uid('USR'), name: data.name, email: data.email, role: 'owner', status: 'active', passwordHash: data.passwordHash };
        db.all('users').push(user);
        Object.assign(db.load().business, { name: data.business, owner: data.name, code: NADI.utils.shopCode() });
        db.save();
        auth.start(user.id, false);
        flow.clear();
        location.href = 'dashboard.html';
      });
    },
    'reset-password'() {
      const data = flow.get();
      if (!data?.verified || data.purpose !== 'reset') { location.replace('forgot-password.html'); return; }
      handle({ password: rules.password, confirm: rules.confirm }, ({ password }) => {
        const user = auth.byEmail(data.email);
        if (!user) throw new Error('Akun tidak ditemukan.');
        db.update('users', user.id, { passwordHash: hash(password) });
        flow.clear();
        auth.logout();
        location.href = 'login.html?reset=1';
      });
    },
  };
  PAGES[page]?.();
});
