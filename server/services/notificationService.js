/* Notifikasi per toko: tandai dibaca, tandai semua dibaca, dan hapus.
   Notifikasi milik peran lain (mis. untuk owner) tidak terlihat dan tidak bisa diubah karyawan. */
const db = require('../db');
const { httpError } = require('../lib/httpError');

const VISIBLE = '(toko_id = ? AND (untuk_peran IS NULL OR untuk_peran = ?))';

async function findVisible(user, id) {
  const row = await db.one(`SELECT id FROM notifikasi WHERE id = ? AND ${VISIBLE}`, [id, user.toko.id, user.role]);
  if (!row) throw httpError(404, 'Notifikasi tidak ditemukan.');
  return row;
}

async function markRead(user, id, read) {
  await findVisible(user, id);
  await db.query(`UPDATE notifikasi SET dibaca = ? WHERE id = ? AND ${VISIBLE}`, [read ? 1 : 0, id, user.toko.id, user.role]);
}

async function markAllRead(user) {
  await db.query(`UPDATE notifikasi SET dibaca = 1 WHERE ${VISIBLE} AND dibaca = 0`, [user.toko.id, user.role]);
}

async function remove(user, id) {
  await findVisible(user, id);
  await db.query(`DELETE FROM notifikasi WHERE id = ? AND ${VISIBLE}`, [id, user.toko.id, user.role]);
}

module.exports = { markRead, markAllRead, remove };
