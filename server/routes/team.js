/* Manajemen tim oleh owner: setujui/tolak pendaftar, aktif/nonaktifkan, reset sandi sementara. */
const express = require('express');
const wrap = require('../lib/wrap');
const { requireAuth, requireOwner } = require('../middleware/auth');
const tokoService = require('../services/tokoService');
const { respondSnapshot } = require('../services/snapshot');

const router = express.Router();
router.use(requireAuth, requireOwner);

router.post('/:id/approve', wrap(async (req, res) => {
  await tokoService.approveMember(req.user, req.params.id);
  res.json(await respondSnapshot(req.user));
}));

router.post('/:id/reject', wrap(async (req, res) => {
  await tokoService.rejectMember(req.user, req.params.id);
  res.json(await respondSnapshot(req.user));
}));

router.patch('/:id', wrap(async (req, res) => {
  await tokoService.setMemberActive(req.user, req.params.id, !!req.body?.active);
  res.json(await respondSnapshot(req.user));
}));

router.post('/:id/reset-password', wrap(async (req, res) => {
  const tempPassword = await tokoService.resetMemberPassword(req.user, req.params.id);
  res.json(await respondSnapshot(req.user, { tempPassword }));
}));

module.exports = router;
