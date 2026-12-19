/* Riwayat percakapan AI per pengguna (disimpan di tabel percakapan & pesan).
   Percakapan hanya bisa dibaca/diubah oleh pemiliknya di toko yang sama. */
const db = require('../db');
const config = require('../config');
const { httpError } = require('../lib/httpError');
const { nowStamp, newId, parseJson } = require('./snapshot');

async function createConversation(user, body) {
  const text = String(body?.text || '').trim();
  if (!text) throw httpError(400, 'Pesan tidak boleh kosong.');
  if (text.length > config.agent.quotas.maxMessageChars) throw httpError(400, `Pesan maksimal ${config.agent.quotas.maxMessageChars} karakter.`);
  const title = String(body?.title || '').trim().slice(0, 200) || (text.length > 34 ? `${text.slice(0, 33)}…` : text);
  const id = newId('CHT');
  const stamp = nowStamp();
  await db.withTransaction(async (connection) => {
    await connection.query(
      'INSERT INTO percakapan (id, toko_id, pengguna_id, judul, dibuat_pada, diperbarui_pada, seed_contoh) VALUES (?, ?, ?, ?, ?, ?, 0)',
      [id, user.toko.id, user.id, title, stamp, stamp],
    );
    await connection.query(
      "INSERT INTO pesan (toko_id, percakapan_id, urutan, peran, teks, tanggal, blok, lampiran) VALUES (?, ?, 1, 'user', ?, ?, NULL, NULL)",
      [user.toko.id, id, text, stamp],
    );
  });
  return { id };
}

/* Menambah pesan pengguna ke percakapan. Balasan AI hanya dibuat server lewat /api/agent/respond,
   sehingga klien tidak bisa menyisipkan pesan atau rekomendasi AI palsu. */
async function addMessage(user, chatId, body) {
  if (body?.role !== 'user') throw httpError(400, 'Hanya pesan pengguna yang dapat dikirim.');
  const text = String(body?.text ?? '');
  if (!text.trim()) throw httpError(400, 'Pesan tidak boleh kosong.');
  if (text.length > config.agent.quotas.maxMessageChars) throw httpError(400, `Pesan maksimal ${config.agent.quotas.maxMessageChars} karakter.`);

  const urutan = await db.withTransaction(async (connection) => {
    const [chats] = await connection.query('SELECT id FROM percakapan WHERE id = ? AND toko_id = ? AND pengguna_id = ? FOR UPDATE', [chatId, user.toko.id, user.id]);
    if (!chats[0]) throw httpError(404, 'Percakapan tidak ditemukan.');
    const [rows] = await connection.query('SELECT COALESCE(MAX(urutan), 0) AS terakhir FROM pesan WHERE percakapan_id = ? AND toko_id = ?', [chatId, user.toko.id]);
    const next = Number(rows[0].terakhir) + 1;
    const stamp = nowStamp();
    await connection.query(
      "INSERT INTO pesan (toko_id, percakapan_id, urutan, peran, teks, tanggal, blok, lampiran) VALUES (?, ?, ?, 'user', ?, ?, NULL, NULL)",
      [user.toko.id, chatId, next, text.trim(), stamp],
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

/* Hapus semua riwayat percakapan milik akun non-owner (AI Agent kini khusus owner).
   Pesan ikut terhapus lewat foreign key ON DELETE CASCADE pada tabel pesan. */
async function purgeEmployeeChats() {
  const result = await db.query(
    `DELETE p FROM percakapan p JOIN pengguna u ON u.id = p.pengguna_id AND u.toko_id = p.toko_id
     WHERE u.peran <> 'owner'`,
  );
  return result.affectedRows || 0;
}

module.exports = { createConversation, addMessage, setMessageApproval, removeConversation, purgeEmployeeChats };
