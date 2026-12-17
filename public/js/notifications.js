/* Toast dan modal kustom (pengganti alert/confirm). */
window.NADI = window.NADI || {};

NADI.ui = (() => {
  const { escape, icon, paintIcons, $, $$ } = NADI.utils;

  function toast(message, type = 'success') {
    let box = $('.toast-stack');
    if (!box) { box = document.createElement('div'); box.className = 'toast-stack'; box.setAttribute('aria-live', 'polite'); document.body.append(box); }
    const el = document.createElement('div');
    el.className = `toast toast--${type}`;
    el.innerHTML = `${icon({ success: 'circle-check', error: 'circle-x', warning: 'triangle-alert', info: 'info' }[type])}<span>${escape(message)}</span>`;
    box.append(el);
    paintIcons();
    setTimeout(() => el.remove(), 3500);
  }

  /* Mengembalikan Promise: null jika batal, atau { value } jika dikonfirmasi.
     input: { label, placeholder, required } menambahkan kolom teks. */
  function modal({ title, message = '', confirmText = 'Simpan', cancelText = 'Batal', variant = 'primary', input, hideCancel = false }) {
    return new Promise((resolve) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'modal';
      dlg.innerHTML = `
        <form method="dialog" novalidate>
          <h2 class="modal__title">${escape(title)}</h2>
          ${message ? `<p class="modal__text">${escape(message)}</p>` : ''}
          ${input ? `<label class="field"><span class="field__label">${escape(input.label)}</span>
            <textarea class="input" rows="3" placeholder="${escape(input.placeholder || '')}"></textarea>
            <span class="field__error">Wajib diisi.</span></label>` : ''}
          <div class="modal__actions">
            ${hideCancel ? '' : `<button type="button" class="btn" data-cancel>${escape(cancelText)}</button>`}
            <button type="submit" class="btn btn--${variant}">${escape(confirmText)}</button>
          </div>
        </form>`;
      document.body.append(dlg);
      let result = null;
      const cancel = $('[data-cancel]', dlg); if (cancel) cancel.onclick = () => dlg.close();
      $('form', dlg).onsubmit = (e) => {
        e.preventDefault();
        const value = input ? $('textarea', dlg).value.trim() : '';
        if (input?.required && !value) { $('.field', dlg).classList.add('field--invalid'); return; }
        result = { value };
        dlg.close();
      };
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
      dlg.showModal();
    });
  }

  /* Dialog informasi dengan isi HTML (isi harus sudah di-escape oleh pemanggil). */
  function panel(title, html) {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal modal--wide';
    dlg.innerHTML = `<div class="modal__head"><h2 class="modal__title">${escape(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Tutup">${icon('x')}</button></div>${html}`;
    document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    paintIcons();
    return dlg;
  }

  /* Dialog formulir. fields: {name, label, type: text|number|select, value, options:[[nilai,label]], required, min, hint}
     validate(values) boleh melempar Error; pesannya ditampilkan di dialog. onSave dipanggil saat valid. */
  function form({ title, fields, confirmText = 'Simpan', onSave }) {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal';
    const control = (f) => f.type === 'select'
      ? `<select class="input" name="${f.name}">${f.options.map(([v, l]) => `<option value="${escape(v)}"${v === f.value ? ' selected' : ''}>${escape(l)}</option>`).join('')}</select>`
      : `<input class="input" name="${f.name}" type="${f.type || 'text'}" value="${escape(f.value ?? '')}" ${f.type === 'number' ? `min="${f.min ?? 0}" step="1" inputmode="numeric"` : 'maxlength="80"'}>`;
    dlg.innerHTML = `<form novalidate><h2 class="modal__title">${escape(title)}</h2><div class="stack" style="margin-top:12px">
      ${fields.map((f) => `<label class="field"><span class="field__label">${escape(f.label)}</span>${control(f)}${f.hint ? `<span class="field__hint">${escape(f.hint)}</span>` : ''}<span class="field__error"></span></label>`).join('')}
      <p class="form-error" role="alert" hidden></p></div>
      <div class="modal__actions"><button type="button" class="btn" data-cancel>Batal</button><button type="submit" class="btn btn--primary">${escape(confirmText)}</button></div></form>`;
    document.body.append(dlg);
    $('[data-cancel]', dlg).onclick = () => dlg.close();
    dlg.addEventListener('close', () => dlg.remove());
    const submitButton = $('button[type="submit"]', dlg);
    const errorBox = $('.form-error', dlg);
    $('form', dlg).onsubmit = async (e) => {
      e.preventDefault();
      errorBox.hidden = true;
      const values = {};
      let valid = true;
      fields.forEach((f) => {
        const input = dlg.querySelector(`[name="${f.name}"]`);
        const raw = input.value.trim();
        const number = Number(raw);
        let message = '';
        if (f.required && !raw) message = 'Wajib diisi.';
        else if (f.type === 'number' && raw && (!Number.isInteger(number) || number < (f.min ?? 0))) message = `Isi bilangan bulat minimal ${f.min ?? 0}.`;
        input.closest('.field').classList.toggle('field--invalid', !!message);
        input.closest('.field').querySelector('.field__error').textContent = message;
        valid = valid && !message;
        values[f.name] = f.type === 'number' ? number : raw;
      });
      if (!valid) return;
      /* onSave boleh async (mis. mengirim ke server); dialog tetap terbuka bila gagal. */
      submitButton.disabled = true;
      try { await onSave(values); dlg.close(); }
      catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; submitButton.disabled = false; }
    };
    dlg.showModal();
  }

  const state = (kind, title, text) => {
    const icons = { empty: 'inbox', loading: 'loader-circle', error: 'circle-alert' };
    return `<div class="state state--${kind}"><span class="state__icon">${icon(icons[kind])}</span><h3>${escape(title)}</h3><p>${escape(text)}</p></div>`;
  };

  /* Tabel responsif. head: [[label, kelas]]; setiap <td> perlu data-label untuk tampilan ponsel. */
  const table = (head, rows) => `<div class="card table-card"><div class="table-wrap"><table class="table table--cards"><thead><tr>${head.map(([label, cls]) => `<th${cls ? ` class="${cls}"` : ''}>${label}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
  /* Tabel berhalaman; tombol memakai data-page-to. */
  function paged(list, current, head, row, size = 15) {
    const pages = Math.max(1, Math.ceil(list.length / size));
    const at = Math.min(current, pages);
    const html = table(head, list.slice((at - 1) * size, at * size).map(row).join(''))
      + `<div class="pager"><span>${NADI.utils.number(list.length)} data · halaman ${at} dari ${pages}</span><span class="row">
        <button type="button" class="btn" data-page-to="${at - 1}" ${at === 1 ? 'disabled' : ''}>Sebelumnya</button>
        <button type="button" class="btn" data-page-to="${at + 1}" ${at === pages ? 'disabled' : ''}>Berikutnya</button></span></div>`;
    return { html, at };
  }

  return { toast, modal, panel, form, state, table, paged };
})();
