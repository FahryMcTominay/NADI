/* Membungkus handler async agar galat (termasuk httpError) diteruskan ke penanganan error Express. */
module.exports = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};
