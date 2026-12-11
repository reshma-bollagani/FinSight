import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errors.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, signTokens } from '../middleware/auth.js';
import { issueSession, seedCategories, randomPasswordHash, tokenHash, publicUser } from '../services/accounts.js';
import { normalizePhone } from '../lib/phone.js';
import { nameSchema } from '../lib/name.js';
import { log, maskEmail } from '../lib/logger.js';

const email = z.string().trim().toLowerCase().email().max(120);
const password = z.string().min(8).max(100);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function authRoutes({ prisma, limiters, emailCheck, mail, sms, otp, verifyGoogle, demo }) {
  const r = Router();
  const h = asyncHandler;

  r.get('/config', (_, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '', demo: process.env.DEMO_ENABLED === 'true', sms: sms.mode(), otp: { email: otp.mode('email'), phone: otp.mode('phone') } }));

  r.post('/auth/login', limiters.login, validate({ body: z.object({ email, password: z.string().min(1).max(100) }) }), h(async (req, res) => {
    const d = req.valid.body;
    const user = await prisma.user.findUnique({ where: { email: d.email } });
    if (!user || !(await bcrypt.compare(d.password, user.password))) { log.warn('auth.login_failed', { method: 'password', email: maskEmail(d.email), ip: req.ip }); throw new HttpError(401, 'Wrong email or password'); }
    const session = await issueSession(prisma, user);
    log.info('auth.login', { userId: user.id, method: 'password' });
    res.json(session);
  }));

  r.post('/auth/google', limiters.auth, validate({ body: z.object({ credential: z.string().min(20).max(4000) }) }), h(async (req, res) => {
    if (!process.env.GOOGLE_CLIENT_ID) throw new HttpError(503, 'Google sign-in is not configured');
    let p;
    try { p = await verifyGoogle(req.valid.body.credential); } catch (e) { log.warn('auth.login_failed', { method: 'google', reason: e.message }); throw new HttpError(401, 'Google sign-in failed. Please try again.'); }
    if (!p?.email || !p.email_verified) throw new HttpError(400, 'Your Google email is not verified');
    const mailAddr = p.email.toLowerCase();
    let user = await prisma.user.findUnique({ where: { email: mailAddr } });
    if (!user) user = await prisma.user.create({ data: { name: p.name || mailAddr.split('@')[0], email: mailAddr, password: await randomPasswordHash(), verified: true } });
    else if (!user.verified) user = await prisma.user.update({ where: { id: user.id }, data: { verified: true, password: await randomPasswordHash() } });
    await seedCategories(prisma, user.id);
    log.info('auth.login', { userId: user.id, method: 'google' });
    res.json(await issueSession(prisma, user));
  }));

  r.post('/auth/refresh', limiters.auth, validate({ body: z.object({ refreshToken: z.string().min(10).max(2000) }) }), h(async (req, res) => {
    try {
      const { id } = jwt.verify(req.valid.body.refreshToken, process.env.JWT_REFRESH_SECRET);
      const user = await prisma.user.findUnique({ where: { id } });
      if (!user?.refreshHash || user.verified === false || user.refreshHash !== tokenHash(req.valid.body.refreshToken)) throw new Error('revoked');
      const t = signTokens(user);
      await prisma.user.update({ where: { id }, data: { refreshHash: tokenHash(t.refreshToken) } });
      res.json(t);
    } catch (e) { log.debug('auth.refresh_rejected', { reason: e.message }); throw new HttpError(401, 'Please log in again'); }
  }));

  // Logging out revokes the refresh token on the server, so a copied token stops working
  r.post('/auth/logout', requireAuth, h(async (req, res) => {
    await prisma.user.update({ where: { id: req.userId }, data: { refreshHash: null } });
    log.info('auth.logout', { userId: req.userId });
    res.json({ ok: true });
  }));

  // Same answer whether or not the email exists, so this cannot be used to discover who has an account
  r.post('/auth/forgot', limiters.forgot, validate({ body: z.object({ email }) }), h(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { email: req.valid.body.email } });
    if (user) {
      const token = crypto.randomBytes(32).toString('hex');
      await prisma.user.update({ where: { id: user.id }, data: { resetHash: sha(token), resetExpires: new Date(Date.now() + 30 * 60e3) } });
      const link = `${process.env.CLIENT_URL || 'http://localhost:5173'}/reset?token=${token}`;
      mail.sendMail(user.email, 'Reset your FinSight password', `Hi ${user.name},\n\nUse this link within 30 minutes to choose a new password:\n${link}\n\nIf you did not ask for this, ignore this email.\n\n- FinSight`).catch((e) => log.error('mail.send_failed', { kind: 'password_reset', reason: e.message }));
    }
    res.json({ ok: true });
  }));

  r.post('/auth/reset', limiters.forgot, validate({ body: z.object({ token: z.string().length(64), password }) }), h(async (req, res) => {
    const user = await prisma.user.findFirst({ where: { resetHash: sha(req.valid.body.token), resetExpires: { gt: new Date() } } });
    if (!user) throw new HttpError(400, 'This reset link is invalid or has expired');
    await prisma.user.update({ where: { id: user.id }, data: { password: await bcrypt.hash(req.valid.body.password, 10), resetHash: null, resetExpires: null, refreshHash: null } });
    res.json({ ok: true });
  }));

  // ----- Email and mobile OTP: the only way to create an account or sign in without a password -----
  const target = z.string().trim().min(3).max(120);
  const normalizeTarget = (channel, raw) => (channel === 'email' ? (email.safeParse(raw).data ?? null) : normalizePhone(raw));
  const badTarget = (channel) => new HttpError(400, channel === 'email' ? 'Enter a valid email address' : 'Enter a valid mobile number');
  const channelName = { email: 'email', phone: 'mobile number' };

  async function sendCode(channel, raw, mode) {
    const to = normalizeTarget(channel, raw);
    if (!to) throw badTarget(channel);
    if (channel === 'email' && mode === 'signup') { const problem = await emailCheck(to); if (problem) throw new HttpError(400, problem); }
    return { ok: true, ...(await otp.send(channel, to)) };
  }

  // Checks the code, then logs in or creates the account. Whether the account exists is only revealed after the code is proven.
  async function verifyCode({ channel, target: raw, code, mode, name }) {
    const to = normalizeTarget(channel, raw);
    if (!to) throw badTarget(channel);
    const find = () => prisma.user.findUnique({ where: channel === 'email' ? { email: to } : { phone: to } });
    const existing = await find();
    const intent = mode || (existing ? 'login' : 'signup'); // callers that do not say which flow they are in get the old "log in or create" behaviour
    let cleanName;
    if (intent === 'signup') {  // a name is mandatory when creating an account, and is checked before the code is used up
      const parsed = nameSchema.safeParse(name);
      if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
      cleanName = parsed.data;
    }
    await otp.check(channel, to, code);
    let user = existing;
    if (intent === 'login') {
      if (!user) throw new HttpError(404, `No account found for this ${channelName[channel]}. Create an account first.`, { needsSignup: true });
    } else {
      if (user || (user = await find())) throw new HttpError(409, 'An account already exists for this. Please log in instead.', { exists: true });
      user = await prisma.user.create({ data: { name: cleanName, ...(channel === 'email' ? { email: to } : { phone: to }), password: await randomPasswordHash(), verified: true } });
      await seedCategories(prisma, user.id);
      log.info('auth.signup', { userId: user.id, method: `otp_${channel}` });
    }
    if (!user.verified) user = await prisma.user.update({ where: { id: user.id }, data: { verified: true } }); // they just proved they own it
    const session = await issueSession(prisma, user);
    log.info('auth.login', { userId: user.id, method: `otp_${channel}` });
    return session;
  }

  const channelEnum = z.enum(['email', 'phone']);
  const codeField = z.string().regex(/^\d{4,8}$/, 'Enter the numeric code');
  r.post('/auth/otp/send', limiters.otpSend, validate({ body: z.object({ channel: channelEnum, target, mode: z.enum(['login', 'signup']).optional() }) }), h(async (req, res) => {
    const { channel, target: t, mode } = req.valid.body;
    res.json(await sendCode(channel, t, mode));
  }));
  r.post('/auth/otp/verify', limiters.auth, validate({ body: z.object({ channel: channelEnum, target, code: codeField, mode: z.enum(['login', 'signup']).optional(), name: z.any().optional() }) }), h(async (req, res) => {
    res.json(await verifyCode(req.valid.body));
  }));

  // Older mobile-only endpoints, kept so existing clients keep working. They use the same code path (so a name is now required for new accounts).
  r.post('/auth/phone/send', limiters.otpSend, validate({ body: z.object({ phone: z.string().min(10).max(20) }) }), h(async (req, res) => res.json(await sendCode('phone', req.valid.body.phone))));
  r.post('/auth/phone/verify', limiters.auth, validate({ body: z.object({ phone: z.string().max(20), code: codeField, name: z.any().optional() }) }), h(async (req, res) => {
    res.json(await verifyCode({ channel: 'phone', target: req.valid.body.phone, code: req.valid.body.code, name: req.valid.body.name }));
  }));

  // The signed-in user's own profile
  r.get('/me', requireAuth, h(async (req, res) => {
    const u = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!u) throw new HttpError(401, 'Session expired');
    res.json({ ...publicUser(u), verified: u.verified, createdAt: u.createdAt });
  }));
  r.patch('/me', requireAuth, limiters.write, validate({ body: z.object({ name: nameSchema }) }), h(async (req, res) => {
    const u = await prisma.user.update({ where: { id: req.userId }, data: { name: req.valid.body.name } });
    res.json(publicUser(u));
  }));

  // One click demo account with realistic data (only when DEMO_ENABLED=true)
  r.post('/demo/login', limiters.auth, h(async (req, res) => {
    if (process.env.DEMO_ENABLED !== 'true') throw new HttpError(404, 'Demo is not enabled');
    res.json(await issueSession(prisma, await demo()));
  }));

  return r;
}
