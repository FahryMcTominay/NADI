/* Satu-satunya tempat membuat koneksi database. Semua kueri lewat pool mysql2.
   Parameter selalu dikirim terpisah dari teks SQL (kueri berparameter) untuk mencegah SQL injection. */
const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.name,
  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
  charset: 'utf8mb4',
  /* DATETIME dikembalikan sebagai string 'YYYY-MM-DD HH:MM:SS' (tanpa konversi zona waktu). */
  dateStrings: true,
});

async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

async function one(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

/* Menjalankan beberapa kueri sebagai satu transaksi: semua berhasil, atau semua dibatalkan. */
async function withTransaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function ping() {
  await pool.query('SELECT 1');
  return true;
}

async function close() {
  await pool.end();
}

module.exports = { pool, query, one, withTransaction, ping, close };
