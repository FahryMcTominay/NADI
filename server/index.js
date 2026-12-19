/* Titik masuk server NADI.
   Express melayani endpoint /api/... dan berkas statis frontend dari public/. */
const express = require('express');
const cookieParser = require('cookie-parser');
const config = require('./config');
const sameOrigin = require('./middleware/sameOrigin');
const { attachUser } = require('./middleware/auth');
const chatService = require('./services/chatService');
const monthlyReportService = require('./services/monthlyReportService');

const app = express();
app.disable('x-powered-by');
/* Di cPanel, aplikasi berjalan di belakang Passenger (reverse proxy). */
app.set('trust proxy', 1);

/* Batas 512 kB agar gambar produk (dikompres di browser) ikut muat; endpoint lain tetap memvalidasi panjang isian. */
app.use(express.json({ limit: '512kb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

/* Semua /api: tolak permintaan lintas situs yang mengubah data, lalu kenali pengguna dari cookie sesi. */
app.use('/api', sameOrigin);
app.use('/api', attachUser);

app.use('/api/health', require('./routes/health'));
app.use('/api/public', require('./routes/public'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/data', require('./routes/data'));
app.use('/api/team', require('./routes/team'));
app.use('/api/invoices', require('./routes/invoices'));
app.use('/api/approvals', require('./routes/approvals'));
app.use('/api/purchase-orders', require('./routes/purchaseOrders'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/chats', require('./routes/chats'));
app.use('/api/agent', require('./routes/agent'));
app.use('/api', require('./routes/catalog')); /* /api/categories dan /api/products */

/* Endpoint /api yang tidak dikenal tetap menjawab JSON, bukan halaman HTML. */
app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'Endpoint tidak ditemukan.' }));

app.use(express.static(config.publicDir, { extensions: ['html'], maxAge: config.isProd ? '1h' : 0 }));

/* Penanganan error terpusat: pengguna melihat pesan ramah, rincian hanya di log server. */
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.expose && error.status) return res.status(error.status).json({ ok: false, error: error.message });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: 'Format permintaan tidak valid.' });
  if (error.type === 'entity.too.large') return res.status(413).json({ ok: false, error: 'Data yang dikirim terlalu besar.' });
  console.error('NADI error:', error);
  res.status(500).json({ ok: false, error: 'Terjadi kesalahan pada server.' });
});

app.listen(config.port, () => {
  console.log(`NADI berjalan di http://localhost:${config.port} (${config.nodeEnv})`);
  console.log(`Berkas statis: ${config.publicDir}`);
  console.log(`Database: ${config.db.user}@${config.db.host}:${config.db.port}/${config.db.name}`);
  console.log(
    config.llmProviders.length
      ? `LLM: ${config.llmProviders.map((p) => `${p.label}=${p.model}`).join(', ')}`
      : 'LLM: belum dikonfigurasi (isi .env)',
  );
  if (!config.hasEnvFile) console.warn('NADI: file .env belum ada. Salin .env.example menjadi .env.');
  /* Kebijakan: hapus riwayat AI karyawan yang mungkin tersisa dari versi sebelumnya. */
  chatService.purgeEmployeeChats()
    .then((count) => { if (count) console.log(`Riwayat AI karyawan dihapus: ${count} percakapan.`); })
    .catch((error) => console.error('Gagal membersihkan riwayat AI karyawan:', error.message));
  monthlyReportService.startScheduler();
});
