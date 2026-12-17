/* Autentikasi sungguhan: kata sandi di-hash bcrypt di server, sesi disimpan di tabel `sesi`.
   Cookie hanya berisi token acak; database menyimpan hash SHA-256 token tersebut. */
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { httpError } = require('../lib/httpError');

const SESSION_COOKIE = 'nadi_sid';
const REMEMBER_DAYS = 30;
const SESSION_HOURS = 12;
const BCRYPT_ROUNDS = 10;
const MAX_FAIL_PER_EMAIL = 5;
const MAX_FAIL_PER_IP = 20;
const FAIL_WINDOW_MINUTES = 15;

/* Hash palsu agar waktu respons untuk email yang tidak terdaftar mirip dengan email terdaftar. */
const DUMMY_HASH = bcrypt.hashSync('bukan-sandi-siapa-pun', BCRYPT_ROUNDS);

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

/* Kolom pengguna + toko yang aman dikirim ke browser (tanpa password_hash). */
const USER_SELECT = `SELECT p.id, p.nama, p.email, p.peran, p.status, p.toko_id,
    t.kode_toko, t.nama AS toko_nama, t.pemilik AS toko_pemilik, t.telepon AS toko_telepon, t.alamat AS toko_alamat
  FROM pengguna p JOIN toko t ON t.id = p.toko_id`;

/* Bentuk data pengguna mengikuti field yang sudah dipakai frontend: { id, name, email, role, ... }. */
function toClientUser(row) {
  return {
    id: row.id,
    name: row.nama,
    email: row.email,
    role: row.peran,
    status: row.status,
    toko: {
      id: row.toko_id,
      code: row.kode_toko,
      name: row.toko_nama,
      owner: row.toko_pemilik,
      phone: row.toko_telepon,
      address: row.toko_alamat,
    },
  };
}

const VALID_ROLES = ['owner', 'employee'];
const VALID_STATUSES = ['active', 'pending', 'inactive'];

async function userFromToken(token) {
  if (!token) return null;
  const row = await db.one(`${USER_SELECT} WHERE p.id = (SELECT pengguna_id FROM sesi WHERE token_hash = ? AND kedaluwarsa > NOW())`, [hashToken(token)]);
  if (!row || row.status !== 'active') return null;
  return toClientUser(row);
}

async function createSession(userRow, remember) {
  const token = crypto.randomBytes(32).toString('hex');
  const hours = remember ? REMEMBER_DAYS * 24 : SESSION_HOURS;
  await db.query('DELETE FROM sesi WHERE kedaluwarsa < NOW()');
  await db.query('INSERT INTO sesi (token_hash, pengguna_id, toko_id, kedaluwarsa, dibuat_pada) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR), NOW())',
    [hashToken(token), userRow.id, userRow.toko_id, hours]);
  return { token, maxAgeMs: remember ? hours * 3600 * 1000 : null };
}

/* Sisa waktu kunci (menit) bila email atau IP terlalu sering gagal login; null bila tidak dikunci. */
async function lockRemaining(email, ip) {
  const rows = await db.query(
    `SELECT kunci, ip, waktu FROM login_gagal
     WHERE (kunci = ? OR ip = ?) AND waktu > DATE_SUB(NOW(), INTERVAL ? MINUTE) ORDER BY waktu ASC`,
    [email, ip, FAIL_WINDOW_MINUTES],
  );
  const byEmail = rows.filter((r) => r.kunci === email);
  const byIp = rows.filter((r) => r.ip === ip);
  const oldest = byEmail.length >= MAX_FAIL_PER_EMAIL ? byEmail[0] : byIp.length >= MAX_FAIL_PER_IP ? byIp[0] : null;
  if (!oldest) return null;
  const unlockAt = new Date(`${oldest.waktu.replace(' ', 'T')}`).getTime() + FAIL_WINDOW_MINUTES * 60000;
  return Math.max(1, Math.ceil((unlockAt - Date.now()) / 60000));
}

async function login({ email, password, remember, ip }) {
  const kunci = String(email || '').trim().toLowerCase();
  const sandi = String(password || '');
  if (!kunci || !sandi) throw httpError(400, 'Email dan kata sandi wajib diisi.');
  if (kunci.length > 160 || sandi.length > 200) throw httpError(400, 'Email atau kata sandi tidak valid.');

  const wait = await lockRemaining(kunci, String(ip || ''));
  if (wait) throw httpError(429, `Terlalu banyak percobaan gagal. Coba lagi dalam ${wait} menit.`);

  const row = await db.one(
    `SELECT p.*, t.kode_toko, t.nama AS toko_nama, t.pemilik AS toko_pemilik, t.telepon AS toko_telepon, t.alamat AS toko_alamat
     FROM pengguna p JOIN toko t ON t.id = p.toko_id WHERE p.email = ?`,
    [kunci],
  );
  const cocok = await bcrypt.compare(sandi, row ? row.password_hash : DUMMY_HASH);

  if (!row || !cocok) {
    await db.query('INSERT INTO login_gagal (kunci, ip, waktu) VALUES (?, ?, NOW())', [kunci, String(ip || '')]);
    throw httpError(401, 'Email atau kata sandi salah.');
  }
  if (row.status === 'pending') throw httpError(403, 'Akun Anda menunggu persetujuan owner. Coba lagi setelah disetujui.');
  if (row.status === 'inactive') throw httpError(403, 'Akun Anda dinonaktifkan oleh owner.');

  await db.query('DELETE FROM login_gagal WHERE kunci = ?', [kunci]);
  const { token, maxAgeMs } = await createSession(row, !!remember);
  return { user: toClientUser(row), token, maxAgeMs };
}

async function logout(token) {
  if (!token) return;
  await db.query('DELETE FROM sesi WHERE token_hash = ?', [hashToken(token)]);
}

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*\d).{8,}$/i;

async function changePassword(userId, current, nextPassword) {
  const baru = String(nextPassword || '');
  if (!PASSWORD_RULE.test(baru)) throw httpError(400, 'Kata sandi baru minimal 8 karakter, berisi huruf dan angka.');
  if (baru.length > 200) throw httpError(400, 'Kata sandi terlalu panjang.');
  const row = await db.one('SELECT id, password_hash FROM pengguna WHERE id = ?', [userId]);
  if (!row) throw httpError(404, 'Akun tidak ditemukan.');
  const cocok = await bcrypt.compare(String(current || ''), row.password_hash);
  if (!cocok) throw httpError(400, 'Kata sandi saat ini salah.');
  const hash = await bcrypt.hash(baru, BCRYPT_ROUNDS);
  await db.query('UPDATE pengguna SET password_hash = ? WHERE id = ?', [hash, userId]);
}

module.exports = { SESSION_COOKIE, BCRYPT_ROUNDS, VALID_ROLES, VALID_STATUSES, toClientUser, createSession, userFromToken, login, logout, changePassword, hashPassword: (plain) => bcrypt.hash(plain, BCRYPT_ROUNDS) };
