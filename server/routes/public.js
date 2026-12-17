/* Statistik publik untuk halaman depan (hanya jumlah, tanpa data bisnis). */
const express = require('express');
const wrap = require('../lib/wrap');
const db = require('../db');

const router = express.Router();

router.get('/stats', wrap(async (req, res) => {
  const [products, invoices] = await Promise.all([
    db.one('SELECT COUNT(*) AS n FROM produk'),
    db.one('SELECT COUNT(*) AS n FROM invoice'),
  ]);
  res.json({ ok: true, products: Number(products.n), invoices: Number(invoices.n) });
}));

module.exports = router;
