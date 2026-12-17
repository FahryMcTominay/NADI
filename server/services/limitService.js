/* Pembatas laju sederhana per IP: mencatat tiap percobaan ke tabel batas_aksi,
   lalu menghitung berapa kali aksi yang sama terjadi dalam jendela waktu terakhir. */
const db = require('../db');
const { httpError } = require('../lib/httpError');

/**
 * @param {string} aksi   nama aksi, mis. 'daftar'
 * @param {string} ip
 * @param {number} maks  jumlah maksimum dalam jendela waktu
 * @param {number} menit panjang jendela waktu (menit)
 * @param {string} pesan pesan galat bila batas terlampaui
 */
async function hit(aksi, ip, maks, menit, pesan) {
  const alamat = String(ip || '');
  await db.query('INSERT INTO batas_aksi (kunci, ip, waktu) VALUES (?, ?, NOW())', [aksi, alamat]);
  const rows = await db.query(
    'SELECT COUNT(*) AS n FROM batas_aksi WHERE kunci = ? AND ip = ? AND waktu > DATE_SUB(NOW(), INTERVAL ? MINUTE)',
    [aksi, alamat, menit],
  );
  /* Bersihkan catatan lama sesekali agar tabel tidak membengkak. */
  if (Math.random() < 0.05) await db.query('DELETE FROM batas_aksi WHERE waktu < DATE_SUB(NOW(), INTERVAL 2 DAY)');
  if (rows[0].n > maks) throw httpError(429, pesan);
}

module.exports = { hit };
