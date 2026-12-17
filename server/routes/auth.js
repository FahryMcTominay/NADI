/* Endpoint autentikasi: cek sesi, masuk, keluar, ubah kata sandi.
   Pendaftaran dan reset sandi lewat email (OTP) ditambahkan di Tahap 2b. */
const express = require('express');
const config = require('../config');
const authService = require('../services/authService');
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
    const { current, next: nextPassword } = req.body || {};
    await authService.changePassword(req.user.id, current, nextPassword);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
