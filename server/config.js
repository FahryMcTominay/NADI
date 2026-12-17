/* Membaca environment variable sekali di awal.
   File ini tidak menyimpan rahasia apa pun; semua nilai datang dari .env. */
const path = require('node:path');
const fs = require('node:fs');
const dotenv = require('dotenv');

const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(ROOT, '.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';

/* Satu penyedia LLM = satu "slot": utama, cadangan 1, cadangan 2.
   Semua memakai format OpenAI-compatible sehingga kode tidak perlu berubah. */
const SLOTS = [
  { label: 'utama', baseUrl: 'LLM_BASE_URL', apiKey: 'LLM_API_KEY', model: 'LLM_MODEL' },
  { label: 'cadangan 1', baseUrl: 'LLM_FALLBACK_BASE_URL', apiKey: 'LLM_FALLBACK_API_KEY', model: 'LLM_FALLBACK_MODEL' },
  { label: 'cadangan 2', baseUrl: 'LLM_FALLBACK2_BASE_URL', apiKey: 'LLM_FALLBACK2_API_KEY', model: 'LLM_FALLBACK2_MODEL' },
];

function readSlot({ label, baseUrl: baseKey, apiKey: keyKey, model: modelKey }) {
  const baseUrl = (process.env[baseKey] || '').trim();
  const apiKey = (process.env[keyKey] || '').trim();
  const model = (process.env[modelKey] || '').trim();
  if (!baseUrl || !apiKey || !model) return null; /* slot kosong/tidak lengkap diabaikan */
  return { label, baseUrl: baseUrl.replace(/\/+$/, ''), apiKey, model };
}

const llmProviders = SLOTS.map(readSlot).filter(Boolean);

/* Uji koneksi LLM boleh dimatikan di hosting agar kuota tidak dipakai orang lain. */
const allowLlmTest = process.env.ALLOW_LLM_TEST ? process.env.ALLOW_LLM_TEST === 'true' : !isProd;

/* Database MySQL/MariaDB (Laragon/XAMPP lokal: root tanpa sandi). */
const db = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  name: process.env.DB_NAME || 'nadi',
};

/* SMTP untuk kode OTP (pendaftaran & reset kata sandi). */
const smtp = {
  host: (process.env.SMTP_HOST || '').trim(),
  port: Number(process.env.SMTP_PORT) || 465,
  secure: (process.env.SMTP_SECURE || 'true').trim() === 'true',
  user: (process.env.SMTP_USER || '').trim(),
  pass: (process.env.SMTP_PASS || '').trim(),
  from: (process.env.MAIL_FROM || process.env.SMTP_USER || '').trim(),
};
const mailConfigured = Boolean(smtp.host && smtp.user && smtp.pass && smtp.from);

module.exports = {
  db,
  smtp,
  mailConfigured,
  root: ROOT,
  publicDir: path.join(ROOT, 'public'),
  port: Number(process.env.PORT) || 3000,
  nodeEnv,
  isProd,
  allowLlmTest,
  llmProviders,
  version: require(path.join(ROOT, 'package.json')).version,
  hasEnvFile: fs.existsSync(path.join(ROOT, '.env')),
};
