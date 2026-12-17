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
  if (!baseUrl && !apiKey && !model) return null;
  if (!baseUrl || !apiKey || !model) {
    console.warn(`NADI: slot LLM "${label}" diabaikan karena LLM_BASE_URL, LLM_API_KEY, atau LLM_MODEL belum lengkap.`);
    return null;
  }
  return { label, baseUrl: baseUrl.replace(/\/+$/, ''), apiKey, model };
}

const llmProviders = SLOTS.map(readSlot).filter(Boolean);

/* Uji koneksi LLM boleh dimatikan di hosting agar kuota tidak dipakai orang lain. */
const allowLlmTest = process.env.ALLOW_LLM_TEST ? process.env.ALLOW_LLM_TEST === 'true' : !isProd;

module.exports = {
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
