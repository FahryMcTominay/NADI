/* Membuat database (bila belum ada) lalu menjalankan skema. Aman dijalankan berulang.
   Jalankan: npm run db:setup */
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const config = require('../config');

function safeName(name) {
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error('DB_NAME hanya boleh berisi huruf, angka, dan garis bawah.');
  return name;
}

(async () => {
  const name = safeName(config.db.name);
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    multipleStatements: true,
  });
  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await connection.query(`USE \`${name}\``);
    const schema = fs.readFileSync(path.join(__dirname, '..', 'sql', 'schema.sql'), 'utf8');
    await connection.query(schema);
    console.log(`Database "${name}" siap (skema diterapkan).`);
  } finally {
    await connection.end();
  }
})().catch((error) => {
  console.error('Gagal menyiapkan database:', error.message);
  console.error('Pastikan MySQL/MariaDB (Laragon/XAMPP) berjalan dan DB_USER/DB_PASSWORD di .env benar.');
  process.exit(1);
});
