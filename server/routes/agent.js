/* Endpoint agen AI: menjawab pertanyaan terakhir pada percakapan milik pengguna. */
const express = require('express');
const wrap = require('../lib/wrap');
const { requireOwner } = require('../middleware/auth');
const agentService = require('../services/agentService');
const { respondSnapshot } = require('../services/snapshot');

/* Menu AI Agent Chat hanya untuk owner; endpoint /api/agent & /api/chats ditolak untuk karyawan. */
const router = express.Router();
router.use(requireOwner);

router.post('/respond', wrap(async (req, res) => {
  const result = await agentService.respond(req.user, req.body);
  res.json(await respondSnapshot(req.user, { reply: result.reply }));
}));

module.exports = router;
