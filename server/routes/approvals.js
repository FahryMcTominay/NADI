/* Pusat persetujuan: buat draf rekomendasi/pengajuan produk (Pending) dan keputusan owner. */
const express = require('express');
const wrap = require('../lib/wrap');
const { requireAuth, requireOwner } = require('../middleware/auth');
const approvalService = require('../services/approvalService');
const purchaseOrderService = require('../services/purchaseOrderService');
const productService = require('../services/productService');
const { respondSnapshot } = require('../services/snapshot');

const router = express.Router();
router.use(requireAuth);

/* Draf rekomendasi dari tombol "Pesan Ulang" (owner maupun karyawan). */
router.post('/recommendation', wrap(async (req, res) => {
  await approvalService.createRecommendation(req.user, req.body);
  res.json(await respondSnapshot(req.user));
}));

/* Pengajuan produk baru oleh karyawan. */
router.post('/product', wrap(async (req, res) => {
  await productService.proposeProduct(req.user, req.body);
  res.json(await respondSnapshot(req.user));
}));

/* Draf rekomendasi berisi banyak item (dari AI Chat). */
router.post('/', wrap(async (req, res) => {
  const approval = await approvalService.submitRecommendation(req.user, req.body);
  res.json(await respondSnapshot(req.user, { approval }));
}));

/* Buat Purchase Order untuk rekomendasi yang sudah disetujui (owner). Biasanya PO dibuat
   otomatis saat keputusan; endpoint ini untuk rekomendasi lama atau bila pembuatan sebelumnya gagal. */
router.post('/:id/purchase-orders', wrap(async (req, res) => {
  const result = await purchaseOrderService.createPurchaseOrders(req.user, req.params.id);
  res.json(await respondSnapshot(req.user, { purchaseOrders: result }));
}));

/* Keputusan owner; service memeriksa ulang peran di server. */
router.post('/:id/decide', wrap(async (req, res) => {
  await approvalService.decideApproval(req.user, req.params.id, req.body);
  res.json(await respondSnapshot(req.user));
}));

module.exports = router;
