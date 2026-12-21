const nodemailer = require('nodemailer');

let transporter = null;

function cleanEnv(value) {
  return String(value || '')
    .trim()
    .replace(/^["']|["']$/g, '');
}

function getTransporter() {
  if (transporter) return transporter;

  const host = cleanEnv(process.env.SMTP_HOST);
  const user = cleanEnv(process.env.SMTP_USER);
  const pass = cleanEnv(process.env.SMTP_PASS).replace(/\s+/g, '');

  if (!host || !user || !pass) return null;

  transporter = nodemailer.createTransport({
    host,
    port: Number.parseInt(process.env.SMTP_PORT || '587', 10),
    secure: cleanEnv(process.env.SMTP_SECURE).toLowerCase() === 'true',
    auth: { user, pass },
    pool: true,
    maxConnections: 3,
    maxMessages: 100,
    // fix86: shorter waits, so a slow mail server answers "try again" in seconds instead of
    // keeping the sign-up page spinning until the browser gives up.
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 15_000,
  });

  return transporter;
}

async function sendMail({ to, subject, html }) {
  const t = getTransporter();
  if (!t) {
    const error = new Error('SMTP is not configured');
    error.code = 'SMTP_NOT_CONFIGURED';
    throw error;
  }

  const info = await t.sendMail({
    from: cleanEnv(process.env.SMTP_FROM) || `Orbit <${cleanEnv(process.env.SMTP_USER)}>`,
    to,
    subject,
    html,
  });

  if (!info || !info.messageId || !Array.isArray(info.accepted) || info.accepted.length === 0) {
    const error = new Error('SMTP did not accept the recipient');
    error.code = 'SMTP_RECIPIENT_NOT_ACCEPTED';
    throw error;
  }

  return info;
}

module.exports = { sendMail };
