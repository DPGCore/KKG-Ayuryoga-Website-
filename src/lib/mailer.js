const nodemailer = require('nodemailer');

const configured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const transport = configured
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
  : null;

const from = process.env.MAIL_FROM || process.env.SMTP_USER || 'no-reply@localhost';

async function sendMail({ to, subject, text, html }) {
  if (!transport) {
    console.log(`\n[mail:not-configured] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return { logged: true };
  }
  try {
    return await transport.sendMail({ from, to, subject, text, html });
  } catch (err) {
    console.error('[mail] send failed:', err.message);
    return { error: err.message };
  }
}

module.exports = { sendMail, mailConfigured: configured };
