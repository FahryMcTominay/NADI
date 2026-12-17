/* Endpoint data utama toko (snapshot untuk cache frontend) dan pengaturan toko/akun. */
const express = require('express');
const wrap = require('../lib/wrap');
const { requireAuth } = require('../middleware/auth');
const { getSnapshot, respondSnapshot } = require('../services/snapshot');
const tokoService = require('../services/tokoService');

const router = express.Router();
router.use(requireAuth);

/* Semua data toko milik pengguna yang sedang masuk (sudah disaring sesuai peran). */
router.get('/', wrap(async (req, res) => {
  res.json({ ok: true, data: await getSnapshot(req.user) });
}));

router.put('/toko/profile', wrap(async (req, res) => {
  await tokoService.updateProfile(req.user, req.body);
  res.json(await respondSnapshot(req.user));
}));

router.post('/toko/shop-code', wrap(async (req, res) => {
  const code = await tokoService.regenerateShopCode(req.user);
  res.json(await respondSnapshot(req.user, { code }));
}));

router.put('/preferences', wrap(async (req, res) => {
  await tokoService.updatePreferences(req.user, req.body);
  res.json(await respondSnapshot(req.user));
}));

router.put('/account', wrap(async (req, res) => {
  await tokoService.updateAccount(req.user, req.body);
  res.json(await respondSnapshot(req.user));
}));

module.exports = router;
