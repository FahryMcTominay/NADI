/* Endpoint autentikasi: cek sesi, masuk, keluar, ubah kata sandi,
   pendaftaran akun, kirim ulang OTP, dan reset kata sandi lewat email. */
const express = require('express');
const config = require('../config');
const authService = require('../services/authService');
const accountService = require('../services/accountService');
const otpService = require('../services/otpService');
const limitService = require('../services/limitService');
const { httpError } = require('../lib/httpError');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function cookieOptions(maxAge) {
  return {
    httpOnly: true, /* JavaScript di browser tidak bisa membaca cookie ini */
    sameSite: 'lax', /* tidak dikirim pada permintaan lintas situs yang mengubah data */
    secure: config.isProd, /* hanya lewat HTTPS di hosting */
    path: '/',
    ...(maxAge ? { maxAge } : {}),
  };
}

/* Dipanggil frontend saat halaman dimuat untuk mengetahui siapa yang sedang masuk. */
router.get('/me', (req, res) => {
  res.json({ ok: true, user: req.user || null });
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password, remember } = req.body || {};
    const result = await authService.login({ email, password, remember: !!remember, ip: req.ip });
    res.cookie(authService.SESSION_COOKIE, result.token, cookieOptions(result.maxAgeMs));
    res.json({ ok: true, user: result.user });
  } catch (error) {
    next(error);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    if (req.sessionToken) await authService.logout(req.sessionToken);
    res.clearCookie(authService.SESSION_COOKIE, cookieOptions(null));
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    if (req.user.email === 'demo@agsiry.site') {
      throw httpError(403, 'Sandi akun demo tidak bisa diubah.');
    }
    const { current, next: nextPassword } = req.body || {};
    await authService.changePassword(req.user.id, current, nextPassword);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

/* --- Pendaftaran akun: langkah 1 minta kode, langkah 2 verifikasi & buat akun --- */
router.post('/register/start', async (req, res, next) => {
  try {
    const { name, email, password, role, business, shopCode } = req.body || {};
    const result = await accountService.registerStart({ name, email, password, role, business, shopCode, ip: req.ip });
    res.json({ ok: true, email: result.email, expiresInMinutes: otpService.TTL_MINUTES });
  } catch (error) {
    next(error);
  }
});

router.post('/register/verify', async (req, res, next) => {
  try {
    const { email, kode } = req.body || {};
    const result = await accountService.registerVerify({ email, kode });
    /* Karyawan menunggu persetujuan owner: belum diberi sesi login. */
    if (result.pending) return res.json({ ok: true, pending: true });
    res.cookie(authService.SESSION_COOKIE, result.session.token, cookieOptions(result.session.maxAgeMs));
    res.json({ ok: true, pending: false, user: result.user });
  } catch (error) {
    next(error);
  }
});

/* Kirim ulang kode dengan data yang sama seperti permintaan terakhir. */
router.post('/otp/resend', async (req, res, next) => {
  try {
    const { email, tujuan } = req.body || {};
    const surel = String(email || '').trim().toLowerCase();
    if (!surel || !['register', 'reset'].includes(tujuan)) throw httpError(400, 'Permintaan tidak valid.');
    await limitService.hit('otp', req.ip, 20, 60, 'Terlalu banyak permintaan kode dari jaringan ini. Coba lagi nanti.');
    const info = await otpService.resend({ email: surel, tujuan });
    res.json({ ok: true, ...info });
  } catch (error) {
    next(error);
  }
});

/* --- Lupa sandi --- */
router.post('/reset/start', async (req, res, next) => {
  try {
    const { email } = req.body || {};
    const result = await accountService.resetStart({ email, ip: req.ip });
    res.json({
      ok: true,
      email: result.email,
      expiresInMinutes: otpService.TTL_MINUTES,
      message: 'Jika email terdaftar dan aktif, kode verifikasi telah dikirim.',
    });
  } catch (error) {
    next(error);
  }
});

router.post('/reset/check', async (req, res, next) => {
  try {
    const { email, kode } = req.body || {};
    const result = await accountService.resetCheck({ email, kode });
    res.json({ ok: true, email: result.email });
  } catch (error) {
    next(error);
  }
});

router.post('/reset/verify', async (req, res, next) => {
  try {
    const { email, kode, password } = req.body || {};
    await accountService.resetVerify({ email, kode, password });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
