/* Profil toko, preferensi AI, kode toko, akun, dan manajemen tim.
   Semua fungsi menerima `user` dari sesi login (req.user); toko_id selalu diambil dari situ. */
const crypto = require('node:crypto');
const db = require('../db');
const { httpError } = require('../lib/httpError');
const authService = require('./authService');
const accountService = require('./accountService');
const { DEFAULT_PREFS, nowStamp, newId, addActivity } = require('./snapshot');

const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RULE = /^[0-9+\-\s()]{8,20}$/;

/* --- Profil bisnis (owner) --- */
async function updateProfile(user, body) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat mengubah profil bisnis.');
  const name = String(body?.name || '').trim();
  const owner = String(body?.owner || '').trim();
  const phone = String(body?.phone || '').trim();
  const address = String(body?.address || '').trim();
  if (name.length < 2 || name.length > 120) throw httpError(400, 'Nama bisnis harus 2–120 karakter.');
  if (owner.length < 2 || owner.length > 120) throw httpError(400, 'Nama pemilik harus 2–120 karakter.');
  if (!PHONE_RULE.test(phone)) throw httpError(400, 'Nomor telepon tidak valid.');
  if (address.length < 1 || address.length > 255) throw httpError(400, 'Alamat wajib diisi (maksimal 255 karakter).');
  await db.query('UPDATE toko SET nama = ?, pemilik = ?, telepon = ?, alamat = ? WHERE id = ?', [name, owner, phone, address, user.toko.id]);
}

/* --- Preferensi AI (owner) --- */
async function updatePreferences(user, body) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat mengubah preferensi AI.');
  const urgentDays = Number(body?.urgentDays);
  const coverWeeks = Number(body?.coverWeeks);
  if (!Number.isInteger(urgentDays) || urgentDays < 1 || urgentDays > 30) throw httpError(400, 'Batas hari restock mendesak tidak valid.');
  if (!Number.isInteger(coverWeeks) || coverWeeks < 1 || coverWeeks > 12) throw httpError(400, 'Batas minggu saran beli tidak valid.');
  const data = {
    ...DEFAULT_PREFS,
    urgentDays,
    coverWeeks,
    showInsight: !!body?.showInsight,
    stockAlerts: !!body?.stockAlerts,
    animate: !!body?.animate,
  };
  await db.query(
    'INSERT INTO preferensi (toko_id, data) VALUES (?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)',
    [user.toko.id, JSON.stringify(data)],
  );
}

/* --- Kode toko: karyawan memakainya saat mendaftar --- */
async function regenerateShopCode(user) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat mengganti kode toko.');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = accountService.newShopCode();
    const taken = await db.one('SELECT id FROM toko WHERE kode_toko = ?', [code]);
    if (taken) continue;
    await db.withTransaction(async (connection) => {
      await connection.query('UPDATE toko SET kode_toko = ? WHERE id = ?', [code, user.toko.id]);
      await addActivity(connection, user.toko.id, { by: user.name, type: 'team', title: 'Kode toko diganti', detail: 'Kode lama tidak berlaku lagi' });
    });
    return code;
  }
  throw httpError(500, 'Gagal membuat kode toko baru. Coba lagi.');
}

/* --- Akun sendiri (semua peran) --- */
async function updateAccount(user, body) {
  const name = String(body?.name || '').trim();
  const email = String(body?.email || '').trim().toLowerCase();
  if (name.length < 2 || name.length > 80) throw httpError(400, 'Nama harus 2–80 karakter.');
  if (!EMAIL_RULE.test(email) || email.length > 160) throw httpError(400, 'Email tidak valid.');
  if (user.email === 'demo@agsiry.site' && email !== user.email) {
    throw httpError(403, 'Email akun demo tidak bisa diubah.');
  }
  const taken = await db.one('SELECT id FROM pengguna WHERE email = ? AND id <> ?', [email, user.id]);
  if (taken) throw httpError(400, 'Email sudah terdaftar.');
  await db.query('UPDATE pengguna SET nama = ?, email = ? WHERE id = ? AND toko_id = ?', [name, email, user.id, user.toko.id]);
}

/* --- Tim (owner) --- */
async function findPendingMember(user, memberId) {
  const member = await db.one('SELECT id, nama, email FROM pengguna WHERE id = ? AND toko_id = ? AND status = ?', [memberId, user.toko.id, 'pending']);
  if (!member) throw httpError(404, 'Permintaan bergabung tidak ditemukan.');
  return member;
}

async function approveMember(user, memberId) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat menyetujui anggota tim.');
  await db.withTransaction(async (connection) => {
    const [rows] = await connection.query('SELECT id, nama, email FROM pengguna WHERE id = ? AND toko_id = ? AND status = ? FOR UPDATE', [memberId, user.toko.id, 'pending']);
    const member = rows[0];
    if (!member) throw httpError(404, 'Permintaan bergabung tidak ditemukan.');
    await connection.query('UPDATE pengguna SET status = ? WHERE id = ?', ['active', member.id]);
    await addActivity(connection, user.toko.id, { by: user.name, type: 'team', title: `Karyawan disetujui · ${member.nama}`, detail: member.email });
  });
}

/* Menolak = menghapus akun pendaftar agar email yang sama bisa mendaftar ulang dengan kode toko yang benar. */
async function rejectMember(user, memberId) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat menolak pendaftar.');
  await db.withTransaction(async (connection) => {
    const [rows] = await connection.query('SELECT id, nama, email FROM pengguna WHERE id = ? AND toko_id = ? AND status = ? FOR UPDATE', [memberId, user.toko.id, 'pending']);
    const member = rows[0];
    if (!member) throw httpError(404, 'Permintaan bergabung tidak ditemukan.');
    await connection.query('DELETE FROM pengguna WHERE id = ?', [member.id]);
    await addActivity(connection, user.toko.id, { by: user.name, type: 'team', title: `Permintaan ditolak · ${member.nama}`, detail: member.email });
  });
}

async function findManagedMember(connection, user, memberId) {
  const [rows] = await connection.query('SELECT id, nama, email, peran, status FROM pengguna WHERE id = ? AND toko_id = ? FOR UPDATE', [memberId, user.toko.id]);
  const member = rows[0];
  if (!member || member.peran === 'owner' || member.status === 'pending') throw httpError(404, 'Akun tidak bisa diubah.');
  return member;
}

/* Mengaktifkan / menonaktifkan karyawan. Menonaktifkan langsung mengakhiri semua sesi login karyawan itu. */
async function setMemberActive(user, memberId, active) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat mengubah status anggota tim.');
  await db.withTransaction(async (connection) => {
    const member = await findManagedMember(connection, user, memberId);
    await connection.query('UPDATE pengguna SET status = ? WHERE id = ?', [active ? 'active' : 'inactive', member.id]);
    if (!active) await connection.query('DELETE FROM sesi WHERE pengguna_id = ?', [member.id]);
    await addActivity(connection, user.toko.id, {
      by: user.name, type: 'team', title: `Akun ${active ? 'diaktifkan' : 'dinonaktifkan'} · ${member.nama}`, detail: member.email,
    });
  });
}

/* Kata sandi sementara acak; ditampilkan sekali ke owner lalu di-hash di server. */
function tempPassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const pick = (chars, n) => Array.from({ length: n }, () => chars[crypto.randomInt(chars.length)]).join('');
  return `${pick(letters, 5)}${pick(digits, 3)}`;
}

async function resetMemberPassword(user, memberId) {
  if (user.role !== 'owner') throw httpError(403, 'Hanya owner yang dapat mereset kata sandi anggota tim.');
  const temp = tempPassword();
  const hash = await authService.hashPassword(temp);
  await db.withTransaction(async (connection) => {
    const member = await findManagedMember(connection, user, memberId);
    await connection.query('UPDATE pengguna SET password_hash = ? WHERE id = ?', [hash, member.id]);
    /* Sesi lama tidak berlaku lagi setelah sandi direset. */
    await connection.query('DELETE FROM sesi WHERE pengguna_id = ?', [member.id]);
    await addActivity(connection, user.toko.id, { by: user.name, type: 'team', title: `Kata sandi direset · ${member.nama}`, detail: member.email });
  });
  return temp;
}

module.exports = {
  updateProfile, updatePreferences, regenerateShopCode, updateAccount,
  approveMember, rejectMember, setMemberActive, resetMemberPassword, tempPassword, nowStamp, newId,
};
