/* Pengaturan, notifikasi, dan log aktivitas. */
NADI.ready.then(() => {
  const { $, $$, icon, paintIcons, escape, date } = NADI.utils;
  const db = NADI.db, ui = NADI.ui, S = NADI.stats;
  const page = document.body.dataset.page;
  const time = (iso) => iso.slice(11, 16).replace(':', '.');
  const options = (list, selected) => list.map(([v, l]) => `<option value="${v}"${String(v) === String(selected) ? ' selected' : ''}>${l}</option>`).join('');

  /* --- Pengaturan --- */
  const field = (name, label, value, extra = '', cls = '') => `<label class="field ${cls}"><span class="field__label">${label}</span><input class="input" name="${name}" value="${escape(value)}" ${extra}><span class="field__error"></span></label>`;
  const submit = '<div class="span-2"><button type="submit" class="btn btn--primary">Simpan Perubahan</button></div>';

  /* rules: { nama: (nilai, semua) => pesan galat atau '' }. Mengembalikan nilai bila valid. */
  function validate(form, rules) {
    const values = {};
    $$('input, select', form).forEach((el) => { values[el.name] = el.type === 'password' ? el.value : el.value.trim(); });
    let first = null;
    Object.entries(rules).forEach(([name, rule]) => {
      const input = form.elements[name];
      const message = rule(values[name], values);
      input.closest('.field').classList.toggle('field--invalid', !!message);
      $('.field__error', input.closest('.field')).textContent = message;
      if (message && !first) first = input;
    });
    first?.focus();
    return first ? null : values;
  }
  const required = (v) => (v ? '' : 'Wajib diisi.');
  function onSubmit(rules, save) {
    const form = $('#panel form');
    form.noValidate = true;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const values = validate(form, rules);
      if (!values) return;
      try {
        const result = await save(values, form);
        if (result === false) ui.toast('Perubahan gagal disimpan.', 'error');
        else ui.toast('Perubahan disimpan.', 'success');
      } catch (error) { ui.toast(error.message || 'Perubahan gagal disimpan.', 'error'); }
    });
  }

  const SECTIONS = {
    bisnis: ['Profil Bisnis', () => {
      const b = db.load().business;
      $('#panel').innerHTML = `<section class="card"><form>
        ${field('name', 'Nama Bisnis', b.name, 'maxlength="60"')}${field('owner', 'Nama Pemilik', b.owner, 'maxlength="60"')}
        ${field('phone', 'Telepon', b.phone, 'maxlength="20" inputmode="tel"')}${field('address', 'Alamat', b.address, 'maxlength="120"', 'span-2')}
        <p class="muted span-2">Data ini tampil di kop invoice.</p>${submit}</form></section>`;
      onSubmit({ name: required, owner: required, address: required, phone: (v) => (/^[0-9+\-\s()]{8,20}$/.test(v) ? '' : 'Nomor telepon tidak valid.') },
        async ({ name, owner, phone, address }) => { await db.updateProfile({ name, owner, phone, address }); });
    }],
    akun: ['Pengaturan Akun', () => {
      const u = NADI.db.currentUser();
      $('#panel').innerHTML = `<section class="card"><h3 class="card__title">Profil Pengguna</h3><form>
        ${field('name', 'Nama', u.name, 'maxlength="60" autocomplete="name"')}${field('email', 'Email', u.email, 'type="email" maxlength="80" autocomplete="email"')}
        ${field('role', 'Peran', NADI.utils.ROLE_LABEL[u.role], 'disabled', 'span-2')}${submit}</form></section>`;
      onSubmit({ name: required, email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Email tidak valid.') },
        async ({ name, email }) => { await db.updateAccount({ name, email }); });
    }],
    tim: ['Tim', () => {
      const b = db.load().business;
      const users = db.all('users');
      const pending = users.filter((u) => u.status === 'pending');
      const team = users.filter((u) => u.status !== 'pending');
      const member = (u) => `<li class="member"><span class="member__info"><strong>${escape(u.name)}</strong><small>${escape(u.email)}</small></span>
        <span class="badge${u.status === 'inactive' ? ' badge--muted' : ''}">${NADI.utils.ROLE_LABEL[u.role]}${u.status === 'inactive' ? ' · nonaktif' : ''}</span>
        ${u.role === 'owner' ? '' : `<span class="member__actions"><button type="button" class="btn btn--ghost btn--sm" data-reset-pass="${escape(u.id)}">Reset sandi</button>
        <button type="button" class="btn btn--ghost btn--sm" data-toggle="${escape(u.id)}">${u.status === 'inactive' ? 'Aktifkan' : 'Nonaktifkan'}</button></span>`}</li>`;
      $('#panel').innerHTML = `<section class="card"><h3 class="card__title">Kode Toko</h3>
        <p class="muted">Bagikan kode ini ke karyawan. Mereka memasukkannya saat mendaftar, lalu menunggu persetujuan Anda.</p>
        <div class="shopcode"><code id="shop-code">${escape(b.code)}</code>
        <button type="button" class="btn btn--ghost btn--sm" data-copy>${icon('copy')}Salin</button>
        <button type="button" class="btn btn--ghost btn--sm" data-regen>${icon('refresh-cw')}Ganti kode</button></div></section>
        <section class="card"><h3 class="card__title">Permintaan Bergabung${pending.length ? ` (${pending.length})` : ''}</h3>
        ${pending.length ? `<ul class="members">${pending.map((u) => `<li class="member"><span class="member__info"><strong>${escape(u.name)}</strong><small>${escape(u.email)}</small></span>
          <span class="member__actions"><button type="button" class="btn btn--primary btn--sm" data-approve="${escape(u.id)}">Setujui</button>
          <button type="button" class="btn btn--ghost btn--sm" data-reject="${escape(u.id)}">Tolak</button></span></li>`).join('')}</ul>` : '<p class="muted">Tidak ada permintaan menunggu.</p>'}</section>
        <section class="card"><h3 class="card__title">Anggota Tim</h3><ul class="members">${team.map(member).join('')}</ul></section>`;
      paintIcons();
    }],
    keamanan: ['Keamanan', () => {
      $('#panel').innerHTML = `<p class="note">Kata sandi disimpan sebagai hash bcrypt di server. NADI tidak pernah menyimpan kata sandi asli.</p>
        <section class="card"><h3 class="card__title">Ubah Kata Sandi</h3><form>
        ${field('current', 'Kata sandi saat ini', '', 'type="password" autocomplete="current-password"', 'span-2')}
        ${field('next', 'Kata sandi baru', '', 'type="password" autocomplete="new-password"')}
        ${field('confirm', 'Ulangi kata sandi baru', '', 'type="password" autocomplete="new-password"')}
        <p class="muted span-2">Minimal 8 karakter, berisi huruf dan angka.</p>${submit}</form></section>`;
      onSubmit({
        current: (v) => (v ? '' : 'Wajib diisi.'),
        next: (v) => (v.length >= 8 && /[a-z]/i.test(v) && /\d/.test(v) ? '' : 'Minimal 8 karakter, berisi huruf dan angka.'),
        confirm: (v, all) => (v && v === all.next ? '' : 'Konfirmasi tidak sama.'),
      }, async ({ current, next }, form) => {
        await NADI.api.post('/api/auth/change-password', { current, next });
        form.reset();
      });
    }],
    ai: ['Preferensi AI', () => {
      const p = S.prefs();
      const toggle = (name, label, hint, checked, locked) => `<label class="setting span-2"><span><strong>${label}</strong><small>${hint}</small></span><input type="checkbox" class="toggle" name="${name}" ${checked ? 'checked' : ''} ${locked ? 'disabled' : ''}></label>`;
      const select = (name, label, list, value) => `<label class="field"><span class="field__label">${label}</span><select class="input" name="${name}">${options(list, value)}</select></label>`;
      $('#panel').innerHTML = `<section class="card"><form>
        ${select('urgentDays', 'Restock mendesak bila stok habis dalam', [3, 5, 7, 14].map((n) => [n, `${n} hari`]), p.urgentDays)}
        ${select('coverWeeks', 'Saran beli mencukupi untuk', [2, 4, 6, 8].map((n) => [n, `${n} minggu`]), p.coverWeeks)}
        ${toggle('showInsight', 'Insight AI di Beranda', 'Tampilkan ringkasan stok di halaman utama.', p.showInsight)}
        ${toggle('stockAlerts', 'Notifikasi stok menipis', 'Dibuat saat penjualan membuat stok di bawah minimum.', p.stockAlerts)}
        ${toggle('animate', 'Tampilkan proses AI bertahap', 'Matikan agar jawaban muncul langsung.', p.animate)}
        ${toggle('approval', 'Wajib persetujuan sebelum pembelian', 'Selalu aktif dan tidak bisa dimatikan.', true, true)}
        ${submit}</form></section>`;
      onSubmit({}, async (_, form) => {
        const f = form.elements;
        await db.updatePreferences({ urgentDays: Number(f.urgentDays.value), coverWeeks: Number(f.coverWeeks.value), showInsight: f.showInsight.checked, stockAlerts: f.stockAlerts.checked, animate: f.animate.checked });
      });
    }],
  };

  function settings() {
    const asked = new URLSearchParams(location.search).get('tab');
    const owner = NADI.auth.isOwner();
    const allowed = Object.entries(SECTIONS).filter(([key]) => owner || ['akun', 'keamanan'].includes(key));
    const tab = allowed.some(([key]) => key === asked) ? asked : allowed[0][0];
    $('#tabs').innerHTML = allowed.map(([key, [label]]) => `<a class="tab-link${key === tab ? ' is-active' : ''}" href="settings.html?tab=${key}" ${key === tab ? 'aria-current="page"' : ''}>${label}</a>`).join('');
    SECTIONS[tab][1]();
    if (tab === 'tim') {
      $('#panel').addEventListener('click', async (e) => {
        const get = (attr) => e.target.closest(`[${attr}]`)?.getAttribute(attr);
        const rerender = () => SECTIONS.tim[1]();
        /* Semua perubahan tim disimpan di server; setelah berhasil, daftar tim digambar ulang dari snapshot baru. */
        const run = async (fn, message) => {
          try { await fn(); rerender(); ui.toast(message); }
          catch (err) { ui.toast(err.message, 'error'); }
        };
        if (e.target.closest('[data-copy]')) {
          try { await navigator.clipboard.writeText(db.load().business.code); ui.toast('Kode toko disalin.'); } catch { ui.toast('Salin manual: ' + db.load().business.code); }
        }
        if (e.target.closest('[data-regen]') && await ui.modal({ title: 'Ganti kode toko?', message: 'Kode lama tidak berlaku lagi. Karyawan yang sudah aktif tidak terpengaruh.', confirmText: 'Ganti kode', variant: 'danger' })) {
          await run(() => db.regenerateShopCode(), 'Kode toko diganti.');
        }
        const approve = get('data-approve'), reject = get('data-reject'), toggle = get('data-toggle'), pass = get('data-reset-pass');
        if (approve) await run(() => db.approveMember(approve), 'Karyawan disetujui.');
        if (reject && await ui.modal({ title: 'Tolak permintaan?', message: 'Akun pendaftar akan dihapus.', confirmText: 'Tolak', variant: 'danger' })) await run(() => db.rejectMember(reject), 'Permintaan ditolak.');
        if (toggle) {
          const u = db.find('users', toggle);
          if (u && (u.status === 'inactive' || await ui.modal({ title: 'Nonaktifkan akun?', message: `${u.name} tidak bisa masuk sampai diaktifkan lagi.`, confirmText: 'Nonaktifkan', variant: 'danger' }))) await run(() => db.setMemberActive(toggle, u.status === 'inactive'), 'Status akun diperbarui.');
        }
        if (pass && await ui.modal({ title: 'Reset kata sandi?', message: 'Kata sandi sementara dibuat dan hanya ditampilkan sekali.', confirmText: 'Reset' })) {
          try {
            const temp = await db.resetMemberPassword(pass);
            rerender();
            await ui.modal({ title: 'Kata sandi sementara', message: `Berikan ke karyawan: ${temp}`, confirmText: 'Sudah dicatat', hideCancel: true });
          } catch (err) { ui.toast(err.message, 'error'); }
        }
      });
    }
  }

  /* --- Notifikasi --- */
  function notifications() {
    let filter = '';
    const targetFor = (n) => (n.title.startsWith('Permintaan bergabung') ? 'settings.html?tab=tim' : n.title.startsWith('Rekomendasi') || n.title.startsWith('Produk baru') || n.title.startsWith('Pengajuan') || n.title.startsWith('Purchase Order') ? 'approvals.html' : n.title.startsWith('Stok habis') ? 'products.html?status=Habis' : n.title.startsWith('Stok') ? 'products.html?status=Menipis' : '');
    function render() {
      const all = [...S.myNotifications()].sort((a, b) => b.date.localeCompare(a.date));
      const unread = all.filter((n) => !n.read).length;
      $('#summary').textContent = unread ? `${unread} belum dibaca` : 'Semua sudah dibaca';
      $('#read-all').disabled = !unread;
      $('#tabs').innerHTML = [['', `Semua (${all.length})`], ['unread', `Belum dibaca (${unread})`]].map(([v, l]) => `<button type="button" data-filter="${v}" aria-pressed="${v === filter}">${l}</button>`).join('');
      const shown = all.filter((n) => !filter || !n.read);
      $('#list').innerHTML = shown.length ? shown.map((n) => `<article class="card notice${n.read ? '' : ' is-unread'}">
        <button type="button" class="notice__body" data-open="${escape(n.id)}"><strong>${escape(n.title)}</strong><small>${escape(n.body)}</small><small>${date(n.date)}, ${time(n.date)}</small></button>
        <button type="button" class="icon-btn" data-drop="${escape(n.id)}" aria-label="Hapus notifikasi">${icon('trash-2')}</button></article>`).join('')
        : ui.state('empty', 'Tidak ada notifikasi', 'Pemberitahuan baru akan muncul di sini.');
      paintIcons();
    }
    $('#read-all').onclick = async () => {
      try { await db.markAllNotificationsRead(); ui.toast('Semua ditandai dibaca.'); }
      catch (err) { ui.toast(err.message, 'error'); }
    };
    document.addEventListener('click', async (e) => {
      const tab = e.target.closest('[data-filter]');
      if (tab) { filter = tab.dataset.filter; render(); }
      const open = e.target.closest('[data-open]');
      if (open) {
        try {
          await db.markNotification(open.dataset.open, true);
          const n = db.find('notifications', open.dataset.open);
          const target = n ? targetFor(n) : '';
          if (target) location.href = target;
        } catch (err) { ui.toast(err.message, 'error'); }
      }
      const drop = e.target.closest('[data-drop]');
      if (drop && await ui.modal({ title: 'Hapus notifikasi?', confirmText: 'Hapus', variant: 'danger' })) {
        try { await db.removeNotification(drop.dataset.drop); } catch (err) { ui.toast(err.message, 'error'); }
      }
    });
    document.addEventListener('nadi:change', render);
    render();
  }

  /* --- Log Aktivitas --- */
  function activityLogs() {
    let current = 1;
    const TYPES = { sale: 'Penjualan', stock: 'Stok', product: 'Produk', ai: 'AI & persetujuan', purchase: 'Pembelian & PO', team: 'Tim' };
    $('#type').innerHTML = options([['', 'Semua jenis'], ...Object.entries(TYPES)], '');
    function render() {
      const q = $('#q').value.trim().toLowerCase(), type = $('#type').value;
      const rows = db.all('activities').filter((a) => (!type || a.type === type) && `${a.title} ${a.detail}`.toLowerCase().includes(q)).sort((a, b) => b.date.localeCompare(a.date));
      if (!rows.length) { $('#list').innerHTML = ui.state('empty', 'Tidak ada aktivitas', 'Ubah pencarian atau filter.'); paintIcons(); return; }
      const result = ui.paged(rows, current, [['Waktu'], ['Oleh'], ['Jenis'], ['Aktivitas'], ['Keterangan']], (a) => `<tr>
        <td data-label="Waktu">${date(a.date)}, ${time(a.date)}</td><td data-label="Oleh">${escape(a.by || 'Sistem')}</td><td data-label="Jenis"><span class="badge">${TYPES[a.type] || 'Lainnya'}</span></td>
        <td data-label="Aktivitas">${escape(a.title)}</td><td data-label="Keterangan">${escape(a.detail)}</td></tr>`);
      current = result.at;
      $('#list').innerHTML = result.html;
    }
    $$('.filters .input').forEach((el) => el.addEventListener('input', () => { current = 1; render(); }));
    document.addEventListener('click', (e) => { const to = e.target.closest('[data-page-to]'); if (to) { current = Number(to.dataset.pageTo); render(); } });
    document.addEventListener('nadi:change', render);
    render();
  }

  ({ settings, notifications, 'activity-logs': activityLogs })[page]?.();
  paintIcons();
});
