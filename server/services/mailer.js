/* Pengiriman email lewat SMTP (nodemailer). Semua kredensial berasal dari .env.
   Bila SMTP belum dikonfigurasi, server menolak dengan jujur — tidak berpura-pura berhasil. */
const nodemailer = require('nodemailer');
const config = require('../config');
const { httpError } = require('../lib/httpError');

let transporter = null;

function getTransporter() {
  if (!config.mailConfigured) throw httpError(503, 'Pengiriman email belum dikonfigurasi di server.');
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: { user: config.smtp.user, pass: config.smtp.pass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
  }
  return transporter;
}

async function sendMail({ to, subject, text, html }) {
  try {
    const info = await getTransporter().sendMail({ from: config.smtp.from, to, subject, text, html });
    return info.messageId;
  } catch (error) {
    if (error.expose) throw error;
    console.error('NADI email gagal:', error.message);
    throw httpError(502, 'Email gagal dikirim. Coba lagi beberapa saat lagi.');
  }
}

/* Dipakai skrip uji untuk memastikan kredensial SMTP benar. */
async function verify() {
  await getTransporter().verify();
}

module.exports = { sendMail, verify, isConfigured: () => config.mailConfigured };
