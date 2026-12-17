/* Titik masuk server NADI.
   Express melayani endpoint /api/... dan berkas statis frontend dari public/. */
const express = require('express');
const config = require('./config');

const app = express();
app.disable('x-powered-by');
/* Di cPanel, aplikasi berjalan di belakang Passenger (reverse proxy). */
app.set('trust proxy', 1);

app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.use('/api/health', require('./routes/health'));

/* Endpoint /api yang tidak dikenal tetap menjawab JSON, bukan halaman HTML. */
app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'Endpoint tidak ditemukan.' }));

app.use(express.static(config.publicDir, { extensions: ['html'], maxAge: config.isProd ? '1h' : 0 }));

/* Penanganan error terpusat: pengguna melihat pesan ramah, rincian hanya di log server. */
app.use((error, req, res, next) => {
  console.error('NADI error:', error);
  if (res.headersSent) return next(error);
  res.status(500).json({ ok: false, error: 'Terjadi kesalahan pada server.' });
});

app.listen(config.port, () => {
  console.log(`NADI berjalan di http://localhost:${config.port} (${config.nodeEnv})`);
  console.log(`Berkas statis: ${config.publicDir}`);
  console.log(
    config.llmProviders.length
      ? `LLM: ${config.llmProviders.map((p) => `${p.label}=${p.model}`).join(', ')}`
      : 'LLM: belum dikonfigurasi (isi .env)',
  );
  if (!config.hasEnvFile) console.warn('NADI: file .env belum ada. Salin .env.example menjadi .env.');
});
