/* Endpoint kesehatan: bukti server hidup, dan uji sambungan keluar ke LLM. */
const express = require('express');
const config = require('../config');
const db = require('../db');
const llm = require('../services/llm');

const router = express.Router();

router.get('/', async (req, res) => {
  let database = 'terhubung';
  try {
    await db.ping();
  } catch (error) {
    database = 'gagal terhubung';
    console.error('NADI health: database tidak bisa dihubungi —', error.message);
  }
  res.json({
    ok: true,
    app: 'NADI',
    version: config.version,
    env: config.nodeEnv,
    time: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    database,
    llmProviders: config.llmProviders.map((p) => `${p.label}: ${p.model}`),
  });
});

/* Uji satu panggilan LLM. Hanya aktif bila ALLOW_LLM_TEST=true. */
router.get('/llm', async (req, res) => {
  if (!config.allowLlmTest) {
    return res.status(404).json({ ok: false, error: 'Endpoint tidak ditemukan.' });
  }
  if (!config.llmProviders.length) {
    return res.status(503).json({
      ok: false,
      error: 'LLM belum dikonfigurasi.',
      hint: 'Isi LLM_BASE_URL, LLM_API_KEY, dan LLM_MODEL di .env, lalu jalankan ulang server.',
    });
  }

  const result = await llm.chat({
    messages: [
      { role: 'system', content: 'Anda asisten toko pertanian. Jawab sangat singkat.' },
      { role: 'user', content: 'Balas dengan satu kata: siap' },
    ],
    // gpt-oss menghabiskan sebagian token untuk penalaran internal sebelum menulis jawaban.
    maxTokens: 200,
  });

  if (!result.ok) {
    return res.status(502).json({
      ok: false,
      error: 'Semua penyedia LLM gagal dihubungi.',
      attempts: result.attempts.map((a) => ({ provider: a.provider, status: a.status, error: a.error })),
    });
  }

  res.json({
    ok: true,
    provider: result.provider,
    model: result.model,
    ms: result.ms,
    usage: result.usage,
    reply: result.text.slice(0, 200),
  });
});

module.exports = router;
