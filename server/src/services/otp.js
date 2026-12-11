// One-time codes for proving ownership of an email address or a mobile number.
// Codes are stored only as HMAC hashes, expire, work once, allow a few attempts, and can be re-sent only after a cooldown.
import crypto from 'crypto';
import { HttpError } from '../middleware/errors.js';
import { otpEchoAllowed } from '../config.js';
import { log, maskEmail, maskPhone } from '../lib/logger.js';

export const OTP = { ttlMs: 10 * 60e3, maxTries: 5, cooldownMs: 30e3, hourlyMax: 5, windowMs: 60 * 60e3 };
const who = (channel, target) => (channel === 'email' ? maskEmail(target) : maskPhone(target));

export function createOtp({ prisma, sms, mail, now = () => new Date() }) {
  const secret = () => process.env.OTP_SECRET || process.env.JWT_SECRET;
  const digest = (channel, target, code) => crypto.createHmac('sha256', secret()).update(`${channel}|${target}|${code}`).digest('hex');
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  // 'twilio' | 'smtp' = real delivery. 'demo' = the code is returned to the browser (never in production). 'off' = cannot send.
  const mode = (channel) => (channel === 'phone' ? sms.mode() : (mail.mode ? mail.mode() : 'smtp') === 'smtp' ? 'smtp' : otpEchoAllowed() ? 'demo' : 'off');

  async function send(channel, target) {
    const t = now(), where = { channel_target: { channel, target } };
    const row = await prisma.otpCode.findUnique({ where });
    const sameWindow = !!row && t - row.windowStart < OTP.windowMs;
    if (row) {
      const wait = Math.ceil((row.lastSentAt.getTime() + OTP.cooldownMs - t.getTime()) / 1000);
      if (wait > 0) { log.warn('otp.cooldown', { channel, to: who(channel, target), wait }); throw new HttpError(429, `Please wait ${wait}s before asking for another code`, { retryAfter: wait }); }
      if (sameWindow && row.sends >= OTP.hourlyMax) { log.warn('otp.hourly_cap', { channel, to: who(channel, target) }); throw new HttpError(429, 'Too many codes requested for this address. Try again in an hour.', { retryAfter: 3600 }); }
    }
    const m = mode(channel);
    if (m === 'off') throw new HttpError(503, channel === 'phone' ? 'SMS is not configured on this server' : 'Email sending is not configured on this server');

    let codeHash = null, devCode;
    try {
      if (channel === 'phone' && m === 'twilio') await sms.start(target);
      else {
        const code = String(crypto.randomInt(100000, 1000000));
        codeHash = digest(channel, target, code);
        if (m === 'demo') devCode = code;
        else await mail.sendMail(target, 'Your FinSight verification code', `Your FinSight verification code is ${code}.\n\nIt expires in 10 minutes and works once. If you did not ask for it, you can ignore this email.\n\n- FinSight`, { sensitive: true });
      }
    } catch (e) {
      log.error('otp.send_failed', { channel, to: who(channel, target), mode: m, reason: e.message });
      throw new HttpError(502, channel === 'phone' ? 'Could not send the SMS. Check the number and try again.' : 'Could not send the email. Check the address and try again.');
    }
    const data = { codeHash, expires: new Date(t.getTime() + OTP.ttlMs), tries: 0, sends: sameWindow ? row.sends + 1 : 1, windowStart: sameWindow ? row.windowStart : t, lastSentAt: t };
    await prisma.otpCode.upsert({ where, update: data, create: { channel, target, ...data } });
    prisma.otpCode.deleteMany({ where: { lastSentAt: { lt: new Date(t.getTime() - OTP.windowMs) } } }).catch(() => {}); // tidy rows whose hourly window is over
    log.info('otp.sent', { channel, to: who(channel, target), mode: m });
    return { mode: m, cooldown: OTP.cooldownMs / 1000, expiresInMinutes: OTP.ttlMs / 60e3, ...(devCode && { devCode }) };
  }

  // Resolves when the code is right (and uses it up). Throws an HttpError otherwise.
  async function check(channel, target, code) {
    const t = now(), where = { channel_target: { channel, target } };
    const row = await prisma.otpCode.findUnique({ where });
    const fail = (status, message, reason) => { log.warn('otp.verify_failed', { channel, to: who(channel, target), reason }); throw new HttpError(status, message); };
    if (!row || row.expires < t) fail(400, 'This code has expired or was never requested. Ask for a new one.', 'expired_or_missing');
    if (row.tries >= OTP.maxTries) fail(429, 'Too many wrong attempts. Ask for a new code.', 'too_many_attempts');
    const ok = row.codeHash ? same(digest(channel, target, code), row.codeHash) : await sms.check(target, code);
    if (!ok) {
      await prisma.otpCode.updateMany({ where: { id: row.id }, data: { tries: { increment: 1 } } });
      const left = OTP.maxTries - row.tries - 1;
      fail(400, left > 0 ? `Incorrect code. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.` : 'Incorrect code. Ask for a new one.', 'wrong_code');
    }
    // Atomic single use: only one request can flip a still-valid code to expired. The row stays so the cooldown and hourly cap keep counting.
    const { count } = await prisma.otpCode.updateMany({ where: { id: row.id, expires: { gte: t } }, data: { expires: new Date(0) } });
    if (!count) fail(400, 'This code has already been used. Ask for a new one.', 'already_used');
    log.info('otp.verified', { channel, to: who(channel, target) });
  }

  return { send, check, mode };
}
