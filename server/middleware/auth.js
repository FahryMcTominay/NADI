/* Middleware autentikasi & peran. Peran SELALU diperiksa di server, bukan hanya di browser. */
const authService = require('../services/authService');

/* Membaca cookie sesi lalu menempelkan data pengguna ke req.user (null bila belum login). */
async function attachUser(req, res, next) {
  try {
    const token = req.cookies?.[authService.SESSION_COOKIE] || null;
    req.sessionToken = token;
    req.user = token ? await authService.userFromToken(token) : null;
    next();
  } catch (error) {
    next(error);
  }
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ ok: false, error: 'Silakan masuk terlebih dahulu.' });
  next();
}

function requireOwner(req, res, next) {
  if (!req.user) return res.status(401).json({ ok: false, error: 'Silakan masuk terlebih dahulu.' });
  if (req.user.role !== 'owner') return res.status(403).json({ ok: false, error: 'Hanya owner yang dapat melakukan ini.' });
  next();
}

module.exports = { attachUser, requireAuth, requireOwner };
