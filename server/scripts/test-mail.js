/* Uji cepat kredensial SMTP tanpa membuka browser.
   Jalankan: npm run test:mail
   Kirim email uji sungguhan: npm run test:mail -- alamat@tujuan.com
   Kata sandi SMTP tidak pernah dicetak. */
const config = require('../config');
const mailer = require('../services/mailer');

(async () => {
  if (!config.mailConfigured) {
    console.error('SMTP belum lengkap di .env. Wajib diisi: SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM.');
    process.exit(1);
  }

  console.log(`SMTP ${config.smtp.host}:${config.smtp.port} (secure=${config.smtp.secure}) sebagai ${config.smtp.user}`);
  console.log(`Pengirim (MAIL_FROM): ${config.smtp.from}`);

  try {
    await mailer.verify();
    console.log('OK: server SMTP menerima kredensial.');
  } catch (error) {
    console.error(`GAGAL: ${error.message}`);
    console.error('Periksa host/port, kecocokan secure (465 = true, 587 = false), dan kata sandi email.');
    process.exit(1);
  }

  const to = (process.argv[2] || '').trim();
  if (!to) {
    console.log('Tidak ada alamat tujuan, jadi belum ada email yang dikirim.');
    console.log('Uji kirim: npm run test:mail -- alamat@tujuan.com');
    return;
  }

  try {
    const id = await mailer.sendMail({
      to,
      subject: 'Uji email NADI',
      text: 'Email ini dikirim oleh npm run test:mail untuk memastikan SMTP NADI berfungsi.',
      html: '<p>Email ini dikirim oleh <b>npm run test:mail</b> untuk memastikan SMTP NADI berfungsi.</p>',
    });
    console.log(`OK: email uji terkirim ke ${to} (messageId ${id}).`);
  } catch (error) {
    console.error(`GAGAL mengirim: ${error.message}`);
    process.exit(1);
  }
})();
