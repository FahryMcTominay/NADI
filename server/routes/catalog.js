/* Kategori, produk, dan penyesuaian stok. Peran diperiksa di service. */
const express = require('express');
const wrap = require('../lib/wrap');
const { requireAuth } = require('../middleware/auth');
const productService = require('../services/productService');
const { respondSnapshot } = require('../services/snapshot');

const router = express.Router();
router.use(requireAuth);

router.post('/categories', wrap(async (req, res) => {
  const id = await productService.saveCategory(req.user, req.body, null);
  res.json(await respondSnapshot(req.user, { id }));
}));

router.put('/categories/:id', wrap(async (req, res) => {
  const id = await productService.saveCategory(req.user, req.body, req.params.id);
  res.json(await respondSnapshot(req.user, { id }));
}));

router.delete('/categories/:id', wrap(async (req, res) => {
  await productService.deleteCategory(req.user, req.params.id);
  res.json(await respondSnapshot(req.user));
}));

router.post('/products', wrap(async (req, res) => {
  const product = await productService.saveProduct(req.user, req.body, null);
  res.json(await respondSnapshot(req.user, { product }));
}));

router.put('/products/:id', wrap(async (req, res) => {
  const product = await productService.saveProduct(req.user, req.body, req.params.id);
  res.json(await respondSnapshot(req.user, { product }));
}));

router.delete('/products/:id', wrap(async (req, res) => {
  await productService.deleteProduct(req.user, req.params.id);
  res.json(await respondSnapshot(req.user));
}));

router.post('/products/:id/stock', wrap(async (req, res) => {
  await productService.adjustStock(req.user, req.params.id, req.body);
  res.json(await respondSnapshot(req.user));
}));

module.exports = router;
