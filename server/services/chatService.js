/* Riwayat percakapan AI per pengguna (disimpan di tabel percakapan & pesan).
   Percakapan hanya bisa dibaca/diubah oleh pemiliknya di toko yang sama. */
const db = require('../db');
const { httpError } = require('../lib/httpError');
const { nowStamp, newId, parseJson } = require('./snapshot');

async function createConversation(user, body) {
  const text = String(body?.text || '').trim();
  const attachment = body?.attachment ? String(body.attachment).trim().slice(0, 255) : null;
  if (!text) throw httpError(400, 'Pesan tidak boleh kosong.');
  if (text.length > 500) throw httpError(400, 'Pesan maksimal 500 karakter.');
  const title = String(body?.title || '').trim().slice(0, 200) || (text.length > 34 ? `${text.slice(0, 33)}…` : text);
  const id = newId('CHT');
  const stamp = nowStamp();
  await db.withTransaction(async (connection) => {
    await connection.query(
      'INSERT INTO percakapan (id, toko_id, pengguna_id, judul, dibuat_pada, diperbarui_pada, seed_contoh) VALUES (?, ?, ?, ?, ?, ?, 0)',
      [id, user.toko.id, user.id, title, stamp, stamp],
    );
    await connection.query(
      "INSERT INTO pesan (toko_id, percakapan_id, urutan, peran, teks, tanggal, blok, lampiran) VALUES (?, ?, 1, 'user', ?, ?, NULL, ?)",
      [user.toko.id, id, text, stamp, attachment],
    );
  });
  return { id };
}

async function addMessage(user, chatId, body) {
  const role = body?.role === 'ai' ? 'ai' : body?.role === 'user' ? 'user' : null;
  if (!role) throw httpError(400, 'Peran pesan tidak dikenal.');
  const text = String(body?.text ?? '');
  if (text.length > 8000) throw httpError(400, 'Pesan terlalu panjang.');
  if (role === 'user' && !text.trim()) throw httpError(400, 'Pesan tidak boleh kosong.');
  let block = null;
  if (role === 'ai' && body?.block && typeof body.block === 'object') {
    const json = JSON.stringify(body.block);
    if (json.length > 100000) throw httpError(400, 'Data balasan terlalu besar.');
    block = json;
  }
  const attachment = role === 'user' && body?.attachment ? String(body.attachment).trim().slice(0, 255) : null;

  const urutan = await db.withTransaction(async (connection) => {
    const [chats] = await connection.query('SELECT id FROM percakapan WHERE id = ? AND toko_id = ? AND pengguna_id = ? FOR UPDATE', [chatId, user.toko.id, user.id]);
    if (!chats[0]) throw httpError(404, 'Percakapan tidak ditemukan.');
    const [rows] = await connection.query('SELECT COALESCE(MAX(urutan), 0) AS terakhir FROM pesan WHERE percakapan_id = ? AND toko_id = ?', [chatId, user.toko.id]);
    const next = Number(rows[0].terakhir) + 1;
    const stamp = nowStamp();
    await connection.query(
      'INSERT INTO pesan (toko_id, percakapan_id, urutan, peran, teks, tanggal, blok, lampiran) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [user.toko.id, chatId, next, role, text, stamp, block, attachment],
    );
    await connection.query('UPDATE percakapan SET diperbarui_pada = ?, seed_contoh = 0 WHERE id = ? AND toko_id = ?', [stamp, chatId, user.toko.id]);
    return next;
  });
  return { urutan };
}

/* Menempelkan ID approval ke balasan AI tertentu (dipakai saat pengguna menekan "Ajukan ke Owner"). */
async function setMessageApproval(user, chatId, urutan, approvalId) {
  const approval = await db.one('SELECT id FROM approval WHERE id = ? AND toko_id = ?', [approvalId, user.toko.id]);
  if (!approval) throw httpError(404, 'Rekomendasi tidak ditemukan.');
  const message = await db.one('SELECT id, blok FROM pesan WHERE percakapan_id = ? AND toko_id = ? AND urutan = ? AND peran = ?', [chatId, user.toko.id, urutan, 'ai']);
  if (!message) throw httpError(404, 'Pesan tidak ditemukan.');
  const chat = await db.one('SELECT id FROM percakapan WHERE id = ? AND toko_id = ? AND pengguna_id = ?', [chatId, user.toko.id, user.id]);
  if (!chat) throw httpError(404, 'Percakapan tidak ditemukan.');
  const block = { ...(parseJson(message.blok) || {}), approvalId };
  await db.query('UPDATE pesan SET blok = ? WHERE id = ?', [JSON.stringify(block), message.id]);
}

async function removeConversation(user, chatId) {
  const result = await db.query('DELETE FROM percakapan WHERE id = ? AND toko_id = ? AND pengguna_id = ?', [chatId, user.toko.id, user.id]);
  if (!result.affectedRows) throw httpError(404, 'Percakapan tidak ditemukan.');
}

module.exports = { createConversation, addMessage, setMessageApproval, removeConversation };
