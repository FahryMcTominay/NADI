/* Purchase Order: kontak pemasok dan pengiriman PO (owner saja).
   Pembuatan PO dilakukan di routes/approvals.js setelah rekomendasi disetujui. */
const express = require('express');
const wrap = require('../lib/wrap');
const { requireOwner } = require('../middleware/auth');
const purchaseOrderService = require('../services/purchaseOrderService');
const { respondSnapshot } = require('../services/snapshot');

const router = express.Router();
router.use(requireOwner);

/* Simpan nomor WhatsApp / email pemasok untuk PO ini (berdasarkan pemasok PO tersebut). */
router.put('/:id/supplier', wrap(async (req, res) => {
  await purchaseOrderService.saveSupplier(req.user, req.params.id, req.body);
  res.json(await respondSnapshot(req.user));
}));

/* Kirim PO lewat WhatsApp (tautan wa.me) atau email (SMTP). */
router.post('/:id/send', wrap(async (req, res) => {
  const result = await purchaseOrderService.sendPurchaseOrder(req.user, req.params.id, req.body);
  res.json(await respondSnapshot(req.user, result));
}));

module.exports = router;
