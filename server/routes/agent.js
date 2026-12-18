/* Endpoint agen AI: menjawab pertanyaan terakhir pada percakapan milik pengguna. */
const express = require('express');
const wrap = require('../lib/wrap');
const { requireAuth } = require('../middleware/auth');
const agentService = require('../services/agentService');
const { respondSnapshot } = require('../services/snapshot');

const router = express.Router();
router.use(requireAuth);

router.post('/respond', wrap(async (req, res) => {
  const result = await agentService.respond(req.user, req.body);
  res.json(await respondSnapshot(req.user, { reply: result.reply }));
}));

module.exports = router;
