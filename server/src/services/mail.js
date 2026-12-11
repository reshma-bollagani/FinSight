import nodemailer from 'nodemailer';
import { log } from '../lib/logger.js';

let cached = { key: '', transport: null };
function transport() {
  if (!process.env.SMTP_USER) return null;
  const key = `${process.env.SMTP_HOST}|${process.env.SMTP_USER}|${process.env.SMTP_PASS}`;
  if (cached.key !== key) {
    cached = { key, transport: nodemailer.createTransport({ host: process.env.SMTP_HOST || 'smtp.gmail.com', port: 587, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } }) };
  }
  return cached.transport;
}

export const mode = () => (transport() ? 'smtp' : 'off');

// Without SMTP settings an ordinary email (password reset, alerts) is only noted in the log, never its body.
// A `sensitive` email (it contains a one-time code) is never logged: without SMTP it throws instead.
export async function sendMail(to, subject, text, { sensitive = false } = {}) {
  const t = transport();
  if (!t) {
    if (sensitive) throw Object.assign(new Error('SMTP is not configured'), { code: 'OFF' });
    log.warn('mail.not_sent', { reason: 'SMTP not configured', subject });
    return;
  }
  await t.sendMail({ from: `FinSight <${process.env.SMTP_USER}>`, to, subject, text });
}
