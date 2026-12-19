/* Riwayat percakapan AI milik pengguna yang sedang masuk. */
const express = require('express');
const wrap = require('../lib/wrap');
const { requireOwner } = require('../middleware/auth');
const chatService = require('../services/chatService');
const { respondSnapshot } = require('../services/snapshot');

/* Riwayat percakapan AI hanya untuk owner. */
const router = express.Router();
router.use(requireOwner);

router.post('/', wrap(async (req, res) => {
  const chat = await chatService.createConversation(req.user, req.body);
  res.json(await respondSnapshot(req.user, { id: chat.id }));
}));

router.post('/:id/messages', wrap(async (req, res) => {
  const message = await chatService.addMessage(req.user, req.params.id, req.body);
  res.json(await respondSnapshot(req.user, { urutan: message.urutan }));
}));

router.patch('/:id/messages/:urutan', wrap(async (req, res) => {
  await chatService.setMessageApproval(req.user, req.params.id, Number(req.params.urutan), String(req.body?.approvalId || ''));
  res.json(await respondSnapshot(req.user));
}));

router.delete('/:id', wrap(async (req, res) => {
  await chatService.removeConversation(req.user, req.params.id);
  res.json(await respondSnapshot(req.user));
}));

module.exports = router;
