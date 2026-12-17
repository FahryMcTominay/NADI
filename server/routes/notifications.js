/* Notifikasi milik pengguna yang sedang masuk (sesuai peran). */
const express = require('express');
const wrap = require('../lib/wrap');
const { requireAuth } = require('../middleware/auth');
const notificationService = require('../services/notificationService');
const { respondSnapshot } = require('../services/snapshot');

const router = express.Router();
router.use(requireAuth);

router.post('/read-all', wrap(async (req, res) => {
  await notificationService.markAllRead(req.user);
  res.json(await respondSnapshot(req.user));
}));

router.patch('/:id', wrap(async (req, res) => {
  await notificationService.markRead(req.user, req.params.id, !!req.body?.read);
  res.json(await respondSnapshot(req.user));
}));

router.delete('/:id', wrap(async (req, res) => {
  await notificationService.remove(req.user, req.params.id);
  res.json(await respondSnapshot(req.user));
}));

module.exports = router;
