/* Invoice penjualan. Karyawan boleh membuat invoice & mengubah status bayar; pembatalan hanya owner. */
const express = require('express');
const wrap = require('../lib/wrap');
const { requireAuth } = require('../middleware/auth');
const salesService = require('../services/salesService');
const { respondSnapshot } = require('../services/snapshot');

const router = express.Router();
router.use(requireAuth);

router.post('/', wrap(async (req, res) => {
  const invoice = await salesService.createInvoice(req.user, req.body);
  res.json(await respondSnapshot(req.user, { invoice }));
}));

router.patch('/:id', wrap(async (req, res) => {
  await salesService.setInvoiceStatus(req.user, req.params.id, req.body);
  res.json(await respondSnapshot(req.user));
}));

router.post('/:id/cancel', wrap(async (req, res) => {
  await salesService.cancelInvoice(req.user, req.params.id);
  res.json(await respondSnapshot(req.user));
}));

module.exports = router;
