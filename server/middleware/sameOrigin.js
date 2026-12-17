/* Perlindungan CSRF sederhana untuk permintaan yang mengubah data (POST/PUT/PATCH/DELETE):
   1. Wajib membawa header X-Requested-With: nadi. Form lintas situs tidak bisa mengirim header khusus,
      dan fetch lintas situs akan ditolak karena server tidak mengizinkan CORS.
   2. Bila browser mengirim header Origin, host-nya harus sama dengan host server. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function sameOrigin(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.get('x-requested-with') !== 'nadi') {
    return res.status(403).json({ ok: false, error: 'Permintaan ditolak.' });
  }
  const origin = req.get('origin');
  if (origin) {
    let originHost = '';
    try { originHost = new URL(origin).host; } catch { /* Origin tidak valid */ }
    if (originHost !== req.get('host')) return res.status(403).json({ ok: false, error: 'Permintaan ditolak.' });
  }
  next();
}

module.exports = sameOrigin;
