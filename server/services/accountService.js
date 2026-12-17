/* Pendaftaran akun (owner/karyawan) dan reset kata sandi lewat kode OTP email. */
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { httpError } = require('../lib/httpError');
const authService = require('./authService');
const otpService = require('./otpService');
const limitService = require('./limitService');

const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_RULE = /^(?=.*[a-z])(?=.*\d).{8,}$/i;
const MAX_TOKO_PER_DAY = 5;
const PREFERENSI_AWAL = { urgentDays: 5, coverWeeks: 4, showInsight: true, stockAlerts: true, animate: true };
/* Tanpa huruf/angka yang mudah tertukar (O/0, I/1). */
const KODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newShopCode() {
  return `TANI-${Array.from(crypto.randomBytes(6), (b) => KODE_CHARS[b % KODE_CHARS.length]).join('')}`;
}
function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
}
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

function validateNewAccount({ name, email, password, role }) {
  const nama = String(name || '').trim();
  const surel = normalizeEmail(email);
  const sandi = String(password || '');
  if (nama.length < 2 || nama.length > 80) throw httpError(400, 'Nama harus 2–80 karakter.');
  if (!EMAIL_RULE.test(surel) || surel.length > 160) throw httpError(400, 'Email tidak valid.');
  if (sandi.length > 200 || !PASSWORD_RULE.test(sandi)) throw httpError(400, 'Kata sandi minimal 8 karakter, berisi huruf dan angka.');
  if (!['owner', 'employee'].includes(role)) throw httpError(400, 'Peran tidak dikenal.');
  return { nama, email: surel, sandi, role };
}

async function registerStart({ name, email, password, role, business, shopCode, ip }) {
  const v = validateNewAccount({ name, email, password, role });
  /* Validasi bentuk isian dulu supaya salah ketik tidak ikut memakai jatah batas laju. */
  let namaToko = null;
  let kode = null;
  if (role === 'owner') {
    namaToko = String(business || '').trim();
    if (namaToko.length < 2 || namaToko.length > 120) throw httpError(400, 'Nama toko harus 2–120 karakter.');
  } else {
    kode = String(shopCode || '').trim().toUpperCase();
    if (!kode) throw httpError(400, 'Kode toko wajib diisi.');
  }
  if (await db.one('SELECT id FROM pengguna WHERE email = ?', [v.email])) throw httpError(400, 'Email sudah terdaftar. Silakan masuk.');
  await limitService.hit('daftar', ip, 10, 60, 'Terlalu banyak percobaan pendaftaran dari jaringan ini. Coba lagi nanti.');

  let tokoId = null;
  if (role === 'owner') {
    const rows = await db.query('SELECT COUNT(*) AS n FROM toko WHERE dibuat_pada >= CURDATE()');
    if (rows[0].n >= MAX_TOKO_PER_DAY) throw httpError(429, 'Pendaftaran toko baru sudah mencapai batas harian. Coba lagi besok.');
  } else {
    const toko = await db.one('SELECT id FROM toko WHERE kode_toko = ?', [kode]);
    if (!toko) throw httpError(400, 'Kode toko tidak ditemukan. Minta kode terbaru ke owner.');
    tokoId = toko.id;
  }

  const passwordHash = await bcrypt.hash(v.sandi, authService.BCRYPT_ROUNDS);
  await otpService.send({
    email: v.email,
    tujuan: 'register',
    data: { role, name: v.nama, passwordHash, business: namaToko, tokoId },
  });
  return { email: v.email };
}

/* Dipanggil setelah kode OTP benar: akun (dan toko untuk owner) dibuat di dalam transaksi. */
async function registerVerify({ email, kode }) {
  const surel = normalizeEmail(email);
  const data = await otpService.verify({ email: surel, tujuan: 'register', kode });
  if (await db.one('SELECT id FROM pengguna WHERE email = ?', [surel])) throw httpError(400, 'Email sudah terdaftar. Silakan masuk.');
  const userId = newId('USR');

  if (data.role === 'owner') {
    const tokoId = await db.withTransaction(async (connection) => {
      const [result] = await connection.query(
        'INSERT INTO toko (kode_toko, nama, pemilik, telepon, alamat, dibuat_pada) VALUES (?, ?, ?, NULL, NULL, NOW())',
        [newShopCode(), data.business, data.name],
      );
      const id = result.insertId;
      await connection.query('INSERT INTO preferensi (toko_id, data) VALUES (?, ?)', [id, JSON.stringify(PREFERENSI_AWAL)]);
      await connection.query(
        'INSERT INTO aktivitas (id, toko_id, oleh, jenis, judul, detail, tanggal) VALUES (?, ?, ?, ?, ?, ?, NOW())',
        [newId('ACT'), id, data.name, 'team', 'Toko dibuat', data.business],
      );
      return id;
    });
    await db.query(
      'INSERT INTO pengguna (id, toko_id, nama, email, password_hash, peran, status, dibuat_pada) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())',
      [userId, tokoId, data.name, surel, data.passwordHash, 'owner', 'active'],
    );
    const row = await db.one(
      `SELECT p.id, p.nama, p.email, p.peran, p.status, p.toko_id,
              t.kode_toko, t.nama AS toko_nama, t.pemilik AS toko_pemilik, t.telepon AS toko_telepon, t.alamat AS toko_alamat
       FROM pengguna p JOIN toko t ON t.id = p.toko_id WHERE p.id = ?`,
      [userId],
    );
    const session = await authService.createSession(row, false);
    return { user: authService.toClientUser(row), session };
  }

  /* Karyawan: akun berstatus pending sampai owner menyetujui. Kode toko dicek ulang. */
  const toko = await db.one('SELECT id, nama FROM toko WHERE id = ?', [data.tokoId]);
  if (!toko) throw httpError(400, 'Toko tidak ditemukan.');
  await db.withTransaction(async (connection) => {
    await connection.query(
      'INSERT INTO pengguna (id, toko_id, nama, email, password_hash, peran, status, dibuat_pada) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())',
      [userId, toko.id, data.name, surel, data.passwordHash, 'employee', 'pending'],
    );
    await connection.query(
      'INSERT INTO notifikasi (id, toko_id, judul, isi, tanggal, dibaca, untuk_peran) VALUES (?, ?, ?, ?, NOW(), 0, ?)',
      [newId('NTF'), toko.id, `Permintaan bergabung: ${data.name}`, 'Menunggu persetujuan Anda di Pengaturan > Tim.', 'owner'],
    );
    await connection.query(
      'INSERT INTO aktivitas (id, toko_id, oleh, jenis, judul, detail, tanggal) VALUES (?, ?, ?, ?, ?, ?, NOW())',
      [newId('ACT'), toko.id, data.name, 'team', `Permintaan bergabung · ${data.name}`, surel],
    );
  });
  return { pending: true };
}

/* Lupa sandi: selalu menjawab sukses agar orang tidak bisa menebak email mana yang terdaftar. */
async function resetStart({ email, ip }) {
  const surel = normalizeEmail(email);
  if (!EMAIL_RULE.test(surel)) throw httpError(400, 'Email tidak valid.');
  await limitService.hit('reset', ip, 10, 60, 'Terlalu banyak permintaan reset sandi dari jaringan ini. Coba lagi nanti.');
  const user = await db.one('SELECT id, status FROM pengguna WHERE email = ?', [surel]);
  if (user && user.status === 'active') {
    await otpService.send({ email: surel, tujuan: 'reset', data: { userId: user.id } });
  }
  return { email: surel };
}

/* Langkah antara reset sandi: pastikan kode benar tanpa menghabiskannya, lalu izinkan halaman sandi baru. */
async function resetCheck({ email, kode }) {
  const surel = normalizeEmail(email);
  const data = await otpService.verify({ email: surel, tujuan: 'reset', kode, consume: false });
  const user = await db.one('SELECT id FROM pengguna WHERE id = ? AND email = ? AND status = ?', [data.userId, surel, 'active']);
  if (!user) throw httpError(400, 'Akun tidak ditemukan atau tidak aktif.');
  return { email: surel };
}

async function resetVerify({ email, kode, password }) {
  const surel = normalizeEmail(email);
  const sandi = String(password || '');
  if (sandi.length > 200 || !PASSWORD_RULE.test(sandi)) throw httpError(400, 'Kata sandi minimal 8 karakter, berisi huruf dan angka.');
  const data = await otpService.verify({ email: surel, tujuan: 'reset', kode });
  const user = await db.one('SELECT id, status FROM pengguna WHERE id = ? AND email = ?', [data.userId, surel]);
  if (!user || user.status !== 'active') throw httpError(400, 'Akun tidak ditemukan atau tidak aktif.');
  const hash = await bcrypt.hash(sandi, authService.BCRYPT_ROUNDS);
  await db.query('UPDATE pengguna SET password_hash = ? WHERE id = ?', [hash, user.id]);
  /* Semua sesi lama dihapus: perangkat yang mungkin dikuasai orang lain otomatis keluar. */
  await db.query('DELETE FROM sesi WHERE pengguna_id = ?', [user.id]);
  return { ok: true };
}

module.exports = { registerStart, registerVerify, resetStart, resetCheck, resetVerify, newShopCode };
