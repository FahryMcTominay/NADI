/* Antarmuka AI Agent Chat. Kecerdasannya ada di ai-service.js. */
NADI.ready.then(() => {
  const { $, escape, icon, paintIcons, toISO, now, dayKey, dateShort, number } = NADI.utils;
  const db = NADI.db, ui = NADI.ui, ai = NADI.ai, S = NADI.stats;
  const log = $('#log'), input = $('#message'), fileInput = $('#file');
  const me = NADI.auth.user();
  const mine = () => db.all('chatHistory').filter((c) => (c.userId || 'USR-1') === me.id);
  let activeId = [...mine()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]?.id || null;
  let running = null; /* { id, steps, index } selama simulasi berjalan */
  let attachment = '';

  const active = () => (activeId ? db.find('chatHistory', activeId) : null);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const time = (iso) => `${dayKey(iso) === dayKey(toISO(now())) ? '' : `${dateShort(iso)}, `}${iso.slice(11, 16).replace(':', '.')}`;
  const lastReply = (chat) => [...(chat?.messages || [])].reverse().find((m) => m.role === 'ai');

  /* Percakapan contoh dibalas saat pertama dibuka; balasannya disimpan ke server. */
  async function hydrate(chat) {
    if (!chat?.seeded) return;
    const reply = ai.analyze(chat.messages[0].text);
    try { await db.addChatMessage(chat.id, { role: 'ai', text: reply.text, block: reply }); }
    catch (error) { console.warn('NADI AI:', error); }
  }

  /* Status persetujuan untuk sebuah balasan berisi rekomendasi. */
  function approvalFor(message) {
    if (message.approvalId) return db.find('approvals', message.approvalId);
    const items = message.recommendation?.items || [];
    const pending = items.map((i) => S.pendingFor(i.productId));
    return pending.length && pending.every((a) => a && a === pending[0]) ? pending[0] : null;
  }

  function replyHTML(m, index) {
    const approval = m.recommendation && approvalFor(m);
    const max = Math.max(1, ...(m.bars?.items.map((b) => b[1]) || []));
    let actions = '';
    if (m.recommendation) {
      actions = `<div class="row">
        ${approval ? `<a class="btn btn--primary" href="approval-detail.html?id=${approval.id}">Lihat Persetujuan</a>` : `<button type="button" class="btn btn--primary" data-submit="${index}">${NADI.auth.isOwner() ? 'Submit for Approval' : 'Ajukan ke Owner'}</button>`}
        <a class="btn" href="products.html?status=Menipis">View Products</a></div>
        <p class="ai-note">${approval ? `Status persetujuan: ${approval.status}. ` : ''}Tidak ada pembelian yang dijalankan tanpa persetujuan ${NADI.auth.isOwner() ? 'Anda' : 'owner'}.</p>`;
    } else if (m.link) {
      actions = `<div class="row"><a class="btn" href="${escape(m.link.href)}">${escape(m.link.label)}</a></div>`;
    }
    return `<div class="msg-ai"><span class="ai-avatar" aria-hidden="true">N</span><div class="msg-ai__body">
      <div class="bubble bubble--ai">${escape(m.text)}</div>
      ${m.stats ? `<div class="ai-stats">${m.stats.map(([l, v]) => `<div class="card"><small>${escape(l)}</small><strong>${escape(v)}</strong></div>`).join('')}</div>` : ''}
      ${m.table ? `<div class="card ai-block"><h4>${escape(m.table.title)}</h4><div class="table-wrap"><table class="table"><thead><tr>${m.table.head.map((h) => `<th>${escape(h)}</th>`).join('')}</tr></thead><tbody>${m.table.rows.map((r) => `<tr>${r.map((c) => `<td>${escape(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>` : ''}
      ${m.bars ? `<div class="card ai-block"><h4>${escape(m.bars.title)}</h4>${m.bars.items.map(([l, v]) => `<div class="hbar"><span>${escape(l)}</span><i style="--w:${v / max}"></i><b>${number(v)}</b></div>`).join('')}</div>` : ''}
      ${actions}<time class="msg-time">${time(m.date)}</time></div></div>`;
  }

  /* Daftar langkah untuk percakapan aktif. */
  function taskHTML() {
    const chat = active();
    let steps;
    if (running && running.id === activeId) {
      steps = running.steps.map((label, i) => [label, i < running.index ? 'done' : i === running.index ? 'processing' : 'waiting']);
    } else {
      const reply = lastReply(chat);
      const last = chat?.messages.at(-1);
      if (last?.role === 'user') steps = [['Memahami instruksi', 'failed']];
      else if (!reply) return '<p class="muted task-empty">Belum ada tugas berjalan.</p>';
      else steps = reply.steps.map((label) => [label, 'done']);
      if (reply?.recommendation && last.role === 'ai') {
        const status = approvalFor(reply)?.status;
        steps[steps.length - 1] = status === 'Approved' ? ['Disetujui', 'done'] : status === 'Rejected' ? ['Ditolak', 'failed'] : [NADI.auth.isOwner() ? 'Menunggu persetujuan Anda' : 'Menunggu persetujuan owner', 'approval'];
      }
    }
    const meta = { waiting: ['clock', 'Menunggu'], processing: ['loader-circle', 'Diproses'], done: ['check', 'Selesai'], approval: ['circle-alert', 'Perlu Persetujuan'], failed: ['x', 'Gagal'] };
    const done = steps.filter(([, s]) => s === 'done').length;
    const needsApproval = steps.some(([, s]) => s === 'approval');
    return `<p class="muted task-count">${done} dari ${steps.length} langkah selesai</p><ol class="task-list">${steps.map(([label, s]) => `<li class="task-step task-step--${s}"><span class="task-step__icon">${icon(meta[s][0])}</span><span>${escape(label)}<small>${meta[s][1]}</small></span></li>`).join('')}</ol>
      ${needsApproval ? '<button type="button" class="btn btn--primary btn--block" data-review>Tinjau &amp; Setujui</button>' : ''}`;
  }

  const chips = () => `<div class="suggestions">${ai.SUGGESTIONS.map((s) => `<button type="button" class="suggestion" data-ask="${escape(s)}" ${running ? 'disabled' : ''}>${escape(s)}</button>`).join('')}</div>`;

  function renderHistory(target) {
    const list = [...mine()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    target.innerHTML = list.length ? list.map((c) => `<li class="${c.id === activeId ? 'is-active' : ''}">
      <button type="button" data-open="${c.id}">${escape(c.title)}</button>
      <button type="button" class="history-delete" data-drop="${c.id}" aria-label="Hapus percakapan ${escape(c.title)}">${icon('trash-2')}</button></li>`).join('')
      : '<li class="muted">Belum ada percakapan.</li>';
  }

  function render(scroll) {
    if (activeId && !active()) activeId = null;
    const chat = active();
    renderHistory($('#history'));
    const sheet = $('#history-sheet');
    if (sheet) renderHistory(sheet);
    const keep = log.scrollTop;
    if (!chat || !chat.messages.length) {
      log.innerHTML = `<div class="card chat-welcome"><span class="ai-avatar">N</span><h3>Apa yang bisa NADI bantu hari ini?</h3>${chips()}</div>`;
    } else {
      const busy = running && running.id === chat.id;
      const unanswered = !busy && chat.messages.at(-1).role === 'user';
      log.innerHTML = chat.messages.map((m, i) => (m.role === 'ai' ? replyHTML(m, i)
        : `<div class="msg-user"><div class="bubble bubble--user">${escape(m.text)}${m.attachment ? `<small>${icon('paperclip')}${escape(m.attachment)}</small>` : ''}</div></div>`)).join('')
        + (busy ? '<div class="msg-ai"><span class="ai-avatar">N</span><div class="bubble typing" aria-label="NADI sedang memproses"><i></i><i></i><i></i></div></div>' : '')
        + (unanswered ? '<div class="form-error">Jawaban belum selesai. <button type="button" class="link" data-retry>Coba lagi</button></div>' : '')
        + `<details class="card task-inline" ${busy ? 'open' : ''}><summary>Proses AI Agent</summary>${taskHTML()}</details>`
        + (busy ? '' : chips());
    }
    $('#task').innerHTML = taskHTML();
    $('#send').disabled = !!running;
    paintIcons();
    /* Tampilkan pertanyaan terakhir beserta awal jawabannya. */
    const question = log.querySelectorAll('.msg-user');
    const top = question.length ? question[question.length - 1].offsetTop - log.offsetTop : 0;
    log.scrollTop = scroll ? (running ? log.scrollHeight : top) : keep;
  }

  async function answer(chatId) {
    const chat = db.find('chatHistory', chatId);
    const question = chat.messages.at(-1);
    running = { id: chatId, steps: ai.stepsFor(question.text), index: 0 };
    render(true);
    try {
      const count = running.steps.length;
      /* Langkah terakhir rekomendasi (persetujuan) tidak pernah diselesaikan otomatis. */
      for (let i = 0; i < count - 1; i++) { await wait(S.prefs().animate ? 400 : 0); running.index = i + 1; render(true); }
      const reply = await ai.respond(question.text);
      await wait(S.prefs().animate ? 350 : 0);
      if (question.attachment) reply.text = `Lampiran "${question.attachment}" diterima, tetapi simulasi ini belum membaca isi file. ${reply.text}`;
      /* Balasan disimpan ke server (tabel pesan); cache & tampilan ikut diperbarui dari respons. */
      await db.addChatMessage(chatId, { role: 'ai', text: reply.text, block: reply });
      running = null;
    } catch (error) {
      console.warn('NADI AI:', error);
      running = null;
      ui.toast('NADI gagal memproses permintaan.', 'error');
    }
    render(true);
  }

  async function ask(text) {
    if (running || !text.trim()) return;
    const clean = text.trim();
    const title = clean.length > 34 ? `${clean.slice(0, 33)}…` : clean;
    try {
      const chat = active();
      if (chat) await db.addChatMessage(chat.id, { role: 'user', text: clean, attachment: attachment || undefined });
      else activeId = await db.createChat({ title, text: clean, attachment: attachment || undefined });
      input.value = '';
      setAttachment('');
      answer(activeId);
    } catch (error) { ui.toast(error.message, 'error'); }
  }

  function setAttachment(name) {
    attachment = name;
    fileInput.value = '';
    $('#chip').hidden = !name;
    $('#chip').innerHTML = name ? `${icon('paperclip')}<span>${escape(name)}</span><button type="button" data-unattach aria-label="Hapus lampiran">${icon('x')}</button>` : '';
    paintIcons();
  }

  async function submit(index) {
    const chat = active();
    const message = chat?.messages[index];
    if (!message?.recommendation) return null;
    try {
      const approval = await db.submitRecommendation(message.recommendation.items, message.recommendation.explanation);
      if (!approval?.id) { ui.toast('Produk dalam rekomendasi ini sudah tidak ada.', 'error'); return null; }
      await db.setChatApproval(chat.id, index + 1, approval.id);
      ui.toast('Diajukan untuk persetujuan.');
      return approval;
    } catch (error) { ui.toast(error.message, 'error'); return null; }
  }

  function open(id) {
    activeId = id;
    hydrate(active());
    render(true);
  }

  function openHistory() {
    const dlg = document.createElement('dialog');
    dlg.className = 'modal chat-history';
    dlg.innerHTML = '<h2 class="modal__title">Riwayat Percakapan</h2><ul id="history-sheet"></ul>';
    document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-open]')) dlg.close(); });
    dlg.addEventListener('close', () => dlg.remove());
    renderHistory($('#history-sheet', dlg));
    dlg.showModal();
    paintIcons();
  }

  $('#composer').addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { ui.toast('Ukuran file maksimal 5 MB.', 'error'); fileInput.value = ''; return; }
    setAttachment(file.name);
  });

  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-new],[data-history],[data-open],[data-drop],[data-ask],[data-attach],[data-unattach],[data-submit],[data-review],[data-retry]');
    if (!t) return;
    const d = t.dataset;
    if ('new' in d) { activeId = null; render(); input.focus(); }
    else if ('history' in d) openHistory();
    else if (d.open) open(d.open);
    else if (d.drop) {
      if (running?.id === d.drop) { ui.toast('Tunggu sampai jawaban selesai.', 'warning'); return; }
      if (await ui.modal({ title: 'Hapus percakapan?', message: 'Riwayat percakapan ini akan hilang.', confirmText: 'Hapus', variant: 'danger' })) {
        try { await db.deleteChat(d.drop); if (activeId === d.drop) activeId = null; render(true); }
        catch (error) { ui.toast(error.message, 'error'); }
      }
    }
    else if (d.ask) ask(d.ask);
    else if ('attach' in d) fileInput.click();
    else if ('unattach' in d) setAttachment('');
    else if (d.submit) submit(Number(d.submit));
    else if ('retry' in d) { if (!running) answer(activeId); }
    else if ('review' in d) {
      const chat = active();
      const reply = lastReply(chat);
      const approval = approvalFor(reply) || await submit(chat.messages.indexOf(reply));
      if (approval) location.href = `approval-detail.html?id=${approval.id}`;
    }
  });
  document.addEventListener('nadi:change', () => { if (!running) render(); });

  if (activeId) hydrate(active());
  render(true);
});
