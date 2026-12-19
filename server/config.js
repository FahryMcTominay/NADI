/* Membaca environment variable sekali di awal.
   File ini tidak menyimpan rahasia apa pun; semua nilai datang dari .env. */
/* Semua tanggal & jam bisnis memakai WIB (Asia/Jakarta), termasuk saat server hosting berzona UTC. */
process.env.TZ = 'Asia/Jakarta';
const path = require('node:path');
const fs = require('node:fs');
const dotenv = require('dotenv');

const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(ROOT, '.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';

/* Satu penyedia LLM = satu "slot": utama, cadangan 1, cadangan 2.
   Semua memakai format OpenAI-compatible sehingga kode tidak perlu berubah.
   reasoningEffort (opsional) hanya dikirim ke penyedia yang mengisinya (mis. groq gpt-oss). */
const SLOTS = [
  { label: 'utama', baseUrl: 'LLM_BASE_URL', apiKey: 'LLM_API_KEY', model: 'LLM_MODEL', effort: 'LLM_REASONING_EFFORT' },
  { label: 'cadangan 1', baseUrl: 'LLM_FALLBACK_BASE_URL', apiKey: 'LLM_FALLBACK_API_KEY', model: 'LLM_FALLBACK_MODEL', effort: 'LLM_FALLBACK_REASONING_EFFORT' },
  { label: 'cadangan 2', baseUrl: 'LLM_FALLBACK2_BASE_URL', apiKey: 'LLM_FALLBACK2_API_KEY', model: 'LLM_FALLBACK2_MODEL', effort: 'LLM_FALLBACK2_REASONING_EFFORT' },
];

function readSlot({ label, baseUrl: baseKey, apiKey: keyKey, model: modelKey, effort: effortKey }) {
  const baseUrl = (process.env[baseKey] || '').trim();
  const apiKey = (process.env[keyKey] || '').trim();
  const model = (process.env[modelKey] || '').trim();
  if (!baseUrl || !apiKey || !model) return null; /* slot kosong/tidak lengkap diabaikan */
  const reasoningEffort = effortKey ? (process.env[effortKey] || '').trim() : '';
  return {
    label,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    apiKey,
    model,
    ...(reasoningEffort ? { reasoningEffort } : {}),
  };
}

const llmProviders = SLOTS.map(readSlot).filter(Boolean);

/* Angka bulat positif dari .env; nilai kosong/tidak valid memakai bawaan. */
function envInt(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : fallback;
}

/* Agen AI: batas panggilan LLM per pertanyaan, ukuran konteks, dan kuota anti-penyalahgunaan.
   Semua kuota dapat diubah lewat .env tanpa mengubah kode (lihat .env.example). */
const agent = {
  enabled: process.env.AGENT_ENABLED ? process.env.AGENT_ENABLED === 'true' : true,
  maxLlmCalls: 3, /* maksimal 3 panggilan LLM per pertanyaan */
  maxToolsPerRound: 4,
  historyMessages: 6,
  maxTokensTool: 600,
  maxTokensFinal: 900,
  timeoutMs: 25000,
  quotas: {
    perUserPerDay: envInt('AGENT_USER_DAILY', 20), /* pertanyaan per akun per hari (tanggal WIB) */
    perTokoPerDay: envInt('AGENT_TOKO_DAILY', 30), /* pertanyaan per toko per hari (tanggal WIB) */
    globalCallsPerDay: envInt('AGENT_GLOBAL_CALLS_DAILY', 70), /* panggilan LLM semua toko per hari (00.00 UTC = 07.00 WIB) */
    globalTokensPerDay: envInt('AGENT_GLOBAL_TOKENS_DAILY', 150000), /* token LLM semua toko per hari (00.00 UTC) */
    cooldownSeconds: envInt('AGENT_COOLDOWN_SECONDS', 10), /* jeda antar pertanyaan per akun */
    tpmTokens: envInt('AGENT_TPM_TOKENS', 5000), /* batas token per 60 detik (semua toko) */
    tpmWindowSeconds: 60,
    maxMessageChars: 500,
  },
};

/* Uji koneksi LLM boleh dimatikan di hosting agar kuota tidak dipakai orang lain. */
const allowLlmTest = process.env.ALLOW_LLM_TEST ? process.env.ALLOW_LLM_TEST === 'true' : !isProd;

/* Laporan bulanan otomatis: aktif default di production; di lokal hanya bila diminta lewat .env. */
const monthlyReport = {
  enabled: process.env.MONTHLY_REPORT_ENABLED ? process.env.MONTHLY_REPORT_ENABLED === 'true' : isProd,
  hour: Math.min(23, envInt('MONTHLY_REPORT_HOUR', 8)), /* jam WIB (0-23) */
};
const port = Number(process.env.PORT) || 3000;
/* Alamat publik untuk tautan di email. Produksi: isi APP_URL=https://domainanda.com */
const appUrl = ((process.env.APP_URL || '').trim() || `http://localhost:${port}`).replace(/\/+$/, '');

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
  port,
  appUrl,
  nodeEnv,
  isProd,
  allowLlmTest,
  llmProviders,
  agent,
  monthlyReport,
  version: require(path.join(ROOT, 'package.json')).version,
  hasEnvFile: fs.existsSync(path.join(ROOT, '.env')),
};
