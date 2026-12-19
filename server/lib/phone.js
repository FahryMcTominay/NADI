/* Normalisasi nomor telepon Indonesia ke format 62xxxxxxxxxx untuk tautan wa.me.
   0812-3456-7890 / +62 812 3456 7890 -> 6281234567890. Mengembalikan '' bila tidak valid. */
function normalizePhone(raw) {
  let digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith('8')) digits = `62${digits}`;
  if (!digits.startsWith('62') || digits.length < 10 || digits.length > 15) return '';
  return digits;
}

module.exports = { normalizePhone };
