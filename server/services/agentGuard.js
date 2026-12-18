/* Penjaga kuota & laju AI Agent (anti-penyalahgunaan).
   Semua batas dibaca dari config.agent.quotas (dapat diatur lewat .env).
   - Pertanyaan per akun & per toko dihitung dari tabel pesan (peran 'user') pada tanggal WIB hari ini.
   - Panggilan & token LLM global dihitung dari tabel penggunaan_ai sejak 00.00 UTC (07.00 WIB).
   - Jeda per akun & batas token per menit dihitung dari waktu server (nowStamp), sama seperti saat data ditulis. */
const config = require('../config');
const db = require('../db');
const { httpError } = require('../lib/httpError');
const { nowStamp } = require('./snapshot');

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/* Saat 00.00 WIB pada tanggal WIB saat ini, dinyatakan sebagai objek Date (instan absolut). */
function startOfWibDay(now = new Date()) {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()) - WIB_OFFSET_MS);
}

/* Saat 00.00 UTC pada tanggal UTC saat ini (= 07.00 WIB), sebagai objek Date. */
function startOfUtcDay(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/* Ubah instan Date menjadi format DATETIME MySQL menurut jam server (sama dengan nowStamp). */
const stamp = (date) => nowStamp(date);

/* Batas pertanyaan: jeda 10 detik, kuota harian per akun & per toko (tanggal WIB). */
async function checkQuestion(user, { chatId, urutan }) {
  const q = config.agent.quotas;
  const now = new Date();

  /* 1. Jeda per akun: masih ada pertanyaan lain dari akun ini dalam cooldownSeconds terakhir?
        Pesan yang sedang menunggu jawaban (chatId + urutan) tidak dihitung sebagai "pertanyaan lain". */
  const since = stamp(new Date(now.getTime() - q.cooldownSeconds * 1000));
  const prev = await db.one(
    `SELECT MAX(p.tanggal) AS terakhir
     FROM pesan p JOIN percakapan c ON c.id = p.percakapan_id AND c.toko_id = p.toko_id
     WHERE p.toko_id = ? AND c.pengguna_id = ? AND p.peran = 'user' AND p.tanggal > ?
       AND NOT (p.percakapan_id = ? AND p.urutan = ?)`,
    [user.toko.id, user.id, since, chatId, urutan],
  );
  if (prev?.terakhir) {
    const last = new Date(String(prev.terakhir).replace(' ', 'T'));
    const elapsed = (now.getTime() - last.getTime()) / 1000;
    const remain = Math.max(1, Math.ceil(q.cooldownSeconds - elapsed));
    if (remain > 0) throw httpError(429, `Tunggu ${remain} detik sebelum bertanya lagi.`);
  }

  /* 2. Kuota harian per akun (tanggal WIB). */
  const wibStart = stamp(startOfWibDay(now));
  const mine = await db.one(
    `SELECT COUNT(*) AS n FROM pesan p JOIN percakapan c ON c.id = p.percakapan_id AND c.toko_id = p.toko_id
     WHERE p.toko_id = ? AND c.pengguna_id = ? AND p.peran = 'user' AND p.tanggal >= ?`,
    [user.toko.id, user.id, wibStart],
  );
  if (Number(mine?.n || 0) > q.perUserPerDay) {
    throw httpError(429, `Batas pertanyaan AI harian untuk akun Anda (${q.perUserPerDay}) sudah tercapai. Coba lagi besok.`);
  }

  /* 3. Kuota harian per toko (tanggal WIB). */
  const toko = await db.one(
    `SELECT COUNT(*) AS n FROM pesan p
     WHERE p.toko_id = ? AND p.peran = 'user' AND p.tanggal >= ?`,
    [user.toko.id, wibStart],
  );
  if (Number(toko?.n || 0) > q.perTokoPerDay) {
    throw httpError(429, `Batas pertanyaan AI harian untuk toko ini (${q.perTokoPerDay}) sudah tercapai. Coba lagi besok.`);
  }
}

/* Pemakaian LLM hari ini (sejak 00.00 UTC) & token 60 detik terakhir. */
async function usageSummary(now = new Date()) {
  const q = config.agent.quotas;
  const dayStart = stamp(startOfUtcDay(now));
  const daily = await db.one(
    'SELECT COUNT(*) AS calls, COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS tokens FROM penggunaan_ai WHERE waktu >= ?',
    [dayStart],
  );
  const tpmSince = stamp(new Date(now.getTime() - q.tpmWindowSeconds * 1000));
  const tpm = await db.one(
    'SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS tokens FROM penggunaan_ai WHERE waktu > ?',
    [tpmSince],
  );
  return {
    calls: Number(daily?.calls || 0),
    tokens: Number(daily?.tokens || 0),
    windowTokens: Number(tpm?.tokens || 0),
  };
}

/* Diperiksa sebelum setiap panggilan LLM. Hasil { ok:false } berisi pesan ramah untuk pengguna. */
async function checkLlmBudget(user) {
  const q = config.agent.quotas;
  const now = new Date();
  const usage = await usageSummary(now);
  if (usage.calls >= q.globalCallsPerDay) {
    return {
      ok: false,
      status: 429,
      message: 'Kuota panggilan AI harian sudah habis. Coba lagi setelah pukul 07.00 WIB.',
    };
  }
  if (usage.tokens >= q.globalTokensPerDay) {
    return {
      ok: false,
      status: 429,
      message: 'Kuota pemakaian AI harian sudah habis. Coba lagi setelah pukul 07.00 WIB.',
    };
  }
  if (usage.windowTokens >= q.tpmTokens) {
    return {
      ok: false,
      status: 429,
      message: 'Terlalu banyak permintaan AI dalam 1 menit terakhir. Coba lagi sebentar lagi.',
    };
  }
  const remainingCalls = q.globalCallsPerDay - usage.calls;
  const remainingWindow = q.tpmTokens - usage.windowTokens;
  console.log(`NADI AI: pemakaian hari ini ${usage.calls}/${q.globalCallsPerDay} panggilan, ${usage.tokens}/${q.globalTokensPerDay} token; 60 dtk terakhir ${usage.windowTokens}/${q.tpmTokens} token (toko ${user.toko.id}).`);
  return { ok: true, remainingCalls, remainingWindow };
}

module.exports = { checkQuestion, checkLlmBudget, usageSummary, startOfWibDay, startOfUtcDay };
