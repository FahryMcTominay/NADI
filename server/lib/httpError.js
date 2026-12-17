/* Galat yang aman ditampilkan ke pengguna (pesan ramah, status HTTP jelas).
   Galat lain dianggap galat internal: pengguna hanya melihat pesan umum. */
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  error.expose = true;
  return error;
}

module.exports = { httpError };
