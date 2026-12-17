/* Sidebar, header, dan navigasi bawah dibangun dari satu konfigurasi. */
window.NADI = window.NADI || {};

NADI.nav = (() => {
  const { $, $$, icon, paintIcons, escape, now, dateHeader, rupiah } = NADI.utils;

  const MENU = [
    { id: 'beranda', label: 'Beranda', icon: 'house', href: 'dashboard.html' },
    { id: 'ai-chat', label: 'AI Agent Chat', icon: 'bot', href: 'pages/ai-chat.html' },
    { id: 'inventori', label: 'Inventori', icon: 'box', children: [
      { id: 'products', label: 'Semua Produk', href: 'pages/products.html' },
      { id: 'add-product', label: 'Tambah Produk', href: 'pages/add-product.html' },
      { id: 'stock-movements', label: 'Pergerakan Stok', href: 'pages/stock-movements.html' },
      { id: 'categories', label: 'Kategori Produk', href: 'pages/categories.html' },
    ] },
    { id: 'invoices-group', label: 'Invoices', icon: 'file-text', children: [
      { id: 'invoices', label: 'Semua Invoice', href: 'pages/invoices.html' },
      { id: 'create-invoice', label: 'Buat Invoice', href: 'pages/create-invoice.html' },
      { id: 'sales-history', label: 'Riwayat Penjualan', href: 'pages/sales-history.html' },
    ] },
    { id: 'pengaturan', label: 'Pengaturan', icon: 'sliders-horizontal', children: [
      { id: 'settings-bisnis', label: 'Profil Bisnis', href: 'pages/settings.html?tab=bisnis' },
      { id: 'settings-akun', label: 'Pengaturan Akun', href: 'pages/settings.html?tab=akun' },
    ] },
  ];

  const pref = {
    get: (k, fallback) => { try { return JSON.parse(localStorage.getItem(`nadi:ui:${k}`)) ?? fallback; } catch { return fallback; } },
    set: (k, v) => { try { localStorage.setItem(`nadi:ui:${k}`, JSON.stringify(v)); } catch { /* preferensi opsional */ } },
  };

  const isOwner = () => NADI.auth.isOwner();
  const OWNER_ONLY_IDS = ['sales-history', 'settings-bisnis'];
  const visible = (c) => isOwner() || !OWNER_ONLY_IDS.includes(c.id);
  const menu = () => MENU.map((m) => (m.children ? { ...m, children: m.children.filter(visible).map((c) => (c.id === 'add-product' && !isOwner() ? { ...c, label: 'Ajukan Produk' } : c)) } : m));

  const root = () => document.body.dataset.root || '';
  const url = (href) => root() + href;
  function activeId() {
    const page = document.body.dataset.page;
    if (page === 'settings') {
      const tab = new URLSearchParams(location.search).get('tab');
      return isOwner() && (!tab || ['bisnis', 'tim', 'ai'].includes(tab)) ? 'settings-bisnis' : 'settings-akun';
    }
    return { 'product-detail': 'products', 'edit-product': 'products', 'invoice-detail': 'invoices', 'approval-detail': 'ai-chat', approvals: 'ai-chat' }[page] || page;
  }

  function sidebarHTML() {
    const active = activeId();
    const open = new Set(pref.get('open', []));
    const items = menu().map((m) => {
      if (!m.children) {
        return `<li><a class="nav-link${m.id === active ? ' is-active' : ''}" href="${url(m.href)}" data-tip="${m.label}" ${m.id === active ? 'aria-current="page"' : ''}>${icon(m.icon)}<span>${m.label}</span></a></li>`;
      }
      const inside = m.children.some((c) => c.id === active);
      const isOpen = inside || open.has(m.id);
      return `<li class="nav-group${isOpen ? ' is-open' : ''}" data-group="${m.id}">
        <button type="button" class="nav-link${inside ? ' is-parent' : ''}" data-tip="${m.label}" aria-expanded="${isOpen}">${icon(m.icon)}<span>${m.label}</span><i class="nav-chevron" data-lucide="chevron-down"></i></button>
        <ul class="nav-sub">${m.children.map((c) => `<li><a class="nav-sublink${c.id === active ? ' is-active' : ''}" href="${url(c.href)}" ${c.id === active ? 'aria-current="page"' : ''}>${c.label}</a></li>`).join('')}</ul>
      </li>`;
    }).join('');
    return `
      <div class="sidebar__brand">
        <a href="${url('dashboard.html')}" class="brand"><span class="brand__mark">${icon('activity')}</span><span class="brand__name">NADI</span></a>
        <button type="button" class="icon-btn" data-collapse aria-label="Ciutkan atau lebarkan sidebar">${icon('panel-left')}</button>
      </div>
      <nav aria-label="Menu utama"><ul class="nav">${items}</ul></nav>
      <button type="button" class="nav-link sidebar__logout" data-logout data-tip="Keluar">${icon('log-out')}<span>Keluar</span></button>`;
  }

  function headerHTML() {
    const pending = NADI.stats.pendingApprovals().length;
        const user = NADI.db.currentUser();
    const unreadNtf = NADI.stats.myNotifications().some((n) => !n.read);
    const initials = user.name.split(' ').map((w) => w[0]).slice(0, 2).join('');
    return `
      <h1 class="header__title">${escape(document.body.dataset.title || 'NADI')}</h1>
      <div class="search">
        ${icon('search')}<input type="search" placeholder="Cari produk atau invoice" aria-label="Cari produk atau invoice" autocomplete="off">
        <div class="dropdown search__results" hidden></div>
      </div>
      <span class="header__date">${dateHeader(now())}</span>
      ${pending ? `<a class="pill pill--warning" href="${url('pages/approvals.html')}" aria-label="${pending} persetujuan menunggu">${icon('clock')}<span>${pending}<span class="pill__text"> Menunggu</span></span></a>` : ''}
      <a class="icon-btn icon-btn--bordered" href="${url('pages/notifications.html')}" aria-label="Notifikasi">${icon('bell')}${unreadNtf ? '<span class="dot"></span>' : ''}</a>
      <div class="menu">
        <button type="button" class="avatar" data-menu aria-haspopup="true" aria-expanded="false" aria-label="Menu pengguna">${escape(initials)}</button>
        <div class="dropdown" hidden>
          <div class="dropdown__head"><strong>${escape(user.name)}</strong><small>${escape(user.email)}</small><span class="role-badge role-badge--${user.role}">${NADI.utils.ROLE_LABEL[user.role]}</span></div>
          <a href="${url('pages/settings.html?tab=akun')}">${icon('user')}Profil</a>
          ${isOwner() ? `<a href="${url('pages/activity-logs.html')}">${icon('history')}Log Aktivitas</a>
          <button type="button" data-reset>${icon('rotate-ccw')}Reset data contoh</button>` : ''}
          <button type="button" data-logout>${icon('log-out')}Keluar</button>
        </div>
      </div>`;
  }

  function bottomHTML() {
    const a = activeId();
    const tabs = [
      ['Beranda', 'house', 'dashboard.html', ['beranda']],
      ['AI Chat', 'bot', 'pages/ai-chat.html', ['ai-chat']],
      ['Inventori', 'box', 'pages/products.html', MENU[2].children.map((c) => c.id)],
      ['Invoices', 'file-text', 'pages/invoices.html', MENU[3].children.map((c) => c.id)],
    ];
    const page = document.body.dataset.page;
    const inMenu = ['approvals', 'approval-detail', 'notifications', 'activity-logs', 'settings'].includes(page);
    return tabs.map(([label, ic, href, ids]) => `<a href="${url(href)}" class="${!inMenu && ids.includes(a) ? 'is-active' : ''}">${icon(ic)}<span>${label}</span></a>`).join('')
      + `<button type="button" data-sheet class="${inMenu ? 'is-active' : ''}">${icon('menu')}<span>Menu</span></button>`;
  }

  /* Di ponsel, sub-menu (mis. Tambah Produk) tampil sebagai tab di atas konten. */
  function subtabsHTML() {
    const a = activeId();
    const group = menu().find((m) => m.children?.some((c) => c.id === a));
    if (!group || ['approvals', 'approval-detail', 'settings'].includes(document.body.dataset.page)) return '';
    return group.children.map((c) => `<a href="${url(c.href)}" class="${c.id === a ? 'is-active' : ''}">${c.label}</a>`).join('');
  }

  function openSheet() {
    const dlg = document.createElement('dialog');
    dlg.className = 'sheet';
    dlg.innerHTML = `<h2>Menu</h2>
      <a href="${url('pages/approvals.html')}">${icon('clipboard-check')}Persetujuan</a>
      <a href="${url('pages/notifications.html')}">${icon('bell')}Notifikasi</a>
      <a href="${url('pages/settings.html?tab=akun')}">${icon('user')}Profil</a>
      ${isOwner() ? `<a href="${url('pages/settings.html?tab=bisnis')}">${icon('sliders-horizontal')}Pengaturan</a>
      <a href="${url('pages/activity-logs.html')}">${icon('history')}Log Aktivitas</a>
      <button type="button" data-reset>${icon('rotate-ccw')}Reset data contoh</button>` : ''}
      <button type="button" data-logout>${icon('log-out')}Keluar</button>`;
    document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('a,button')) dlg.close(); });
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    paintIcons();
  }

  function search(input) {
    const box = input.parentElement.querySelector('.search__results');
    const q = input.value.trim().toLowerCase();
    if (!q) { box.hidden = true; return; }
    const products = NADI.db.all('products').filter((p) => `${p.name} ${p.sku}`.toLowerCase().includes(q)).slice(0, 5);
    const invoices = NADI.db.all('invoices').filter((i) => `${i.number} ${i.customer}`.toLowerCase().includes(q)).slice(-5).reverse();
    box.innerHTML = products.map((p) => `<a href="${url(`pages/product-detail.html?id=${p.id}`)}">${icon('box')}<span>${escape(p.name)}<small>${escape(p.sku)} · stok ${p.stock} ${escape(p.unit)}</small></span></a>`).join('')
      + invoices.map((i) => `<a href="${url(`pages/invoice-detail.html?id=${i.id}`)}">${icon('file-text')}<span>${i.number}<small>${escape(i.customer)} · ${rupiah(i.total)}</small></span></a>`).join('')
      || '<p class="dropdown__empty">Tidak ada hasil.</p>';
    box.hidden = false;
    paintIcons();
  }

  async function resetData() {
    const ok = await NADI.ui.modal({ title: 'Reset data contoh?', message: 'Data toko akan diganti dengan data awal. Akun tetap disimpan.', confirmText: 'Reset', variant: 'danger' });
    if (ok) { NADI.db.reset(); NADI.ui.toast('Data contoh dipulihkan.'); }
  }

  async function logout() {
    const ok = await NADI.ui.modal({ title: 'Keluar dari NADI?', message: 'Anda perlu masuk kembali untuk membuka aplikasi.', confirmText: 'Keluar' });
    if (ok) { await NADI.auth.logout(); location.href = url('index.html'); }
  }

  function init() {
    const app = $('.app');
    if (!app) return;
    const sidebar = $('.sidebar'), header = $('.header'), bottom = $('.bottom-nav');
    const narrow = matchMedia('(max-width: 1099px)');
    let narrowOpen = false;
    const applyCollapse = () => app.classList.toggle('is-collapsed', narrow.matches ? !narrowOpen : pref.get('collapsed', false));
    const render = () => {
      sidebar.innerHTML = sidebarHTML(); header.innerHTML = headerHTML(); bottom.innerHTML = bottomHTML();
      const tabs = $('.subtabs'); tabs.innerHTML = subtabsHTML();
      paintIcons();
    };
    const toggleSidebar = () => {
      if (narrow.matches) narrowOpen = !narrowOpen; else pref.set('collapsed', !app.classList.contains('is-collapsed'));
      applyCollapse();
    };
    render(); applyCollapse();
    narrow.addEventListener('change', applyCollapse);
    document.addEventListener('nadi:change', render);

    document.addEventListener('click', (e) => {
      const t = e.target;
      if (t.closest('[data-collapse]')) toggleSidebar();
      const groupBtn = t.closest('.nav-group > button');
      if (groupBtn) {
        const group = groupBtn.parentElement;
        if (app.classList.contains('is-collapsed')) { toggleSidebar(); group.classList.add('is-open'); }
        else group.classList.toggle('is-open');
        groupBtn.setAttribute('aria-expanded', group.classList.contains('is-open'));
        pref.set('open', $$('.nav-group.is-open').map((g) => g.dataset.group));
      }
      if (t.closest('[data-logout]')) logout();
      if (t.closest('[data-reset]')) resetData();
      if (t.closest('[data-sheet]')) openSheet();
      const trigger = t.closest('[data-menu]');
      $$('.menu').forEach((m) => {
        const btn = $('[data-menu]', m), panel = $('.dropdown', m);
        panel.hidden = btn === trigger ? !panel.hidden : true;
        btn.setAttribute('aria-expanded', !panel.hidden);
      });
      if (!t.closest('.search')) $$('.search__results').forEach((b) => { b.hidden = true; });
    });
    document.addEventListener('input', (e) => { if (e.target.closest('.search')) search(e.target); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $$('.dropdown').forEach((d) => { d.hidden = true; }); });
  }

  return { init, MENU };
})();
