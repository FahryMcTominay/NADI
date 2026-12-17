/* Kode OTP 6 digit sekali pakai, dikirim lewat email.
   - Database hanya menyimpan hash SHA-256 kode (bukan kode aslinya).
   - Berlaku 5 menit, maksimal 5 percobaan salah, kirim ulang minimal 30 detik sekali. */
const crypto = require('node:crypto');
const db = require('../db');
const config = require('../config');
const mailer = require('./mailer');
const { httpError } = require('../lib/httpError');

const TTL_MINUTES = 5;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 30;

const hash = (code) => crypto.createHash('sha256').update(String(code)).digest('hex');
/* Kolom JSON di mysql2 sudah berupa objek; tetap ditangani bila suatu saat berupa teks. */
const parseData = (data) => (data == null ? null : typeof data === 'string' ? JSON.parse(data) : data);
const generate = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const labelOf = (tujuan) => (tujuan === 'register' ? 'pendaftaran akun NADI' : 'pengaturan ulang kata sandi NADI');

/* Membuat kode baru untuk email+tujuan, membatalkan kode lama yang belum terpakai, lalu mengirim email. */
async function send({ email, tujuan, data }) {
  const lastRow = await db.query(
    'SELECT TIMESTAMPDIFF(SECOND, dibuat_pada, NOW()) AS detik FROM otp WHERE email = ? AND tujuan = ? ORDER BY id DESC LIMIT 1',
    [email, tujuan],
  );
  if (lastRow[0] && lastRow[0].detik < RESEND_SECONDS) {
    throw httpError(429, `Tunggu ${RESEND_SECONDS - lastRow[0].detik} detik sebelum meminta kode baru.`);
  }

  const code = generate();
  await db.query('UPDATE otp SET terpakai = 1 WHERE email = ? AND tujuan = ? AND terpakai = 0', [email, tujuan]);
  await db.query(
    `INSERT INTO otp (email, tujuan, kode_hash, data, kedaluwarsa, percobaan, terpakai, dibuat_pada)
     VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE), 0, 0, NOW())`,
    [email, tujuan, hash(code), data ? JSON.stringify(data) : null, TTL_MINUTES],
  );
  await db.query('DELETE FROM otp WHERE dibuat_pada < DATE_SUB(NOW(), INTERVAL 1 DAY)');

  const label = labelOf(tujuan);
  try {
    await mailer.sendMail({
      to: email,
      subject: `Kode verifikasi NADI: ${code}`,
      text: `Kode verifikasi ${label} Anda: ${code}\n\nKode berlaku ${TTL_MINUTES} menit. Jangan berikan kode ini kepada siapa pun.\nJika Anda tidak merasa memintanya, abaikan email ini.`,
      html: `<p>Kode verifikasi <b>${label}</b> Anda:</p>
        <p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p>
        <p>Kode berlaku ${TTL_MINUTES} menit. Jangan berikan kode ini kepada siapa pun.</p>
        <p>Jika Anda tidak merasa memintanya, abaikan email ini.</p>`,
    });
  } catch (error) {
    /* Email gagal terkirim: batalkan kode agar tidak ada kode "menggantung". */
    await db.query('UPDATE otp SET terpakai = 1 WHERE email = ? AND tujuan = ? AND terpakai = 0', [email, tujuan]);
    throw error;
  }
  /* Di mode pengembangan, kode juga dicetak di terminal agar mudah diuji. Di produksi tidak. */
  if (!config.isProd) console.log(`NADI OTP (mode pengembangan): ${code} untuk ${email} (${tujuan})`);
  return { expiresInMinutes: TTL_MINUTES, resendAfterSeconds: RESEND_SECONDS };
}

/* Mengirim ulang kode dengan data yang sama seperti permintaan terakhir. */
async function resend({ email, tujuan }) {
  const row = await db.one('SELECT data FROM otp WHERE email = ? AND tujuan = ? ORDER BY id DESC LIMIT 1', [email, tujuan]);
  if (!row) throw httpError(400, 'Permintaan kode tidak ditemukan. Silakan ulangi dari awal.');
  const data = parseData(row.data);
  return send({ email, tujuan, data });
}

/* Mengembalikan data yang tersimpan pada OTP bila kode benar; melempar galat bila salah/kedaluwarsa.
   consume=false dipakai untuk mengecek kode tanpa menghabiskannya (alur: cek OTP -> halaman sandi baru). */
async function verify({ email, tujuan, kode, consume = true }) {
  const masukan = String(kode || '').replace(/\D/g, '');
  if (masukan.length !== 6) throw httpError(400, 'Kode harus 6 digit angka.');
  const row = await db.one(
    `SELECT id, kode_hash, data, percobaan, (kedaluwarsa < NOW()) AS lewat
     FROM otp WHERE email = ? AND tujuan = ? AND terpakai = 0 ORDER BY id DESC LIMIT 1`,
    [email, tujuan],
  );
  if (!row) throw httpError(400, 'Kode tidak ditemukan atau sudah dipakai. Minta kode baru.');
  if (Number(row.lewat) === 1) throw httpError(400, 'Kode sudah kedaluwarsa. Minta kode baru.');
  if (row.percobaan >= MAX_ATTEMPTS) throw httpError(429, 'Terlalu banyak percobaan salah. Minta kode baru.');

  if (row.kode_hash !== hash(masukan)) {
    await db.query('UPDATE otp SET percobaan = percobaan + 1 WHERE id = ?', [row.id]);
    const sisa = MAX_ATTEMPTS - (row.percobaan + 1);
    throw httpError(400, sisa > 0 ? `Kode salah. Sisa percobaan: ${sisa}.` : 'Kode salah. Batas percobaan habis, minta kode baru.');
  }
  if (!consume) return parseData(row.data) || {};
  /* Hanya satu permintaan yang bisa memakai kode (update bersyarat). */
  const result = await db.query('UPDATE otp SET terpakai = 1 WHERE id = ? AND terpakai = 0', [row.id]);
  if (!result.affectedRows) throw httpError(400, 'Kode sudah dipakai. Minta kode baru.');
  return parseData(row.data) || {};
}

module.exports = { send, resend, verify, TTL_MINUTES };
