import { makeApp, signup, auth } from './helpers/app.js';
import { log } from '../src/lib/logger.js';

const clock = (iso = '2026-12-04T10:00:00Z') => { const c = { t: new Date(iso), advance: (s) => { c.t = new Date(c.t.getTime() + s * 1000); } }; c.now = () => c.t; return c; };
const sendEmail = (api, target, mode = 'signup') => api.post('/api/auth/otp/send').send({ channel: 'email', target, mode });
const verifyEmail = (api, body) => api.post('/api/auth/otp/verify').send({ channel: 'email', ...body });

describe('email OTP: signup and login', () => {
  test('a new account needs a verified code and a name, and gets default categories', async () => {
    const { api, prisma } = makeApp();
    const s = await sendEmail(api, 'New@Example.com');
    expect(s.status).toBe(200);
    expect(s.body).toMatchObject({ ok: true, mode: 'demo', cooldown: 30, expiresInMinutes: 10 });
    const v = await verifyEmail(api, { target: 'new@example.com', code: s.body.devCode, mode: 'signup', name: 'Asha Rao' });
    expect(v.status).toBe(200);
    expect(v.body.user).toMatchObject({ name: 'Asha Rao', email: 'new@example.com' });
    expect((await prisma.user.findUnique({ where: { email: 'new@example.com' } })).verified).toBe(true);
    expect((await api.get('/api/categories').set(auth(v.body.accessToken))).body.length).toBeGreaterThan(5);
  });

  test('without a code there is no way in: signup without OTP is gone and a wrong code never creates an account', async () => {
    const { api, prisma } = makeApp();
    const old = await api.post('/api/auth/signup').send({ name: 'Asha', email: 'a@example.com', password: 'password123' });
    expect(old.status).toBeGreaterThanOrEqual(400); // the unverified password signup no longer exists
    expect(old.body.accessToken).toBeUndefined();
    await sendEmail(api, 'a@example.com');
    const bad = await verifyEmail(api, { target: 'a@example.com', code: '000000', mode: 'signup', name: 'Asha' });
    expect(bad.status).toBe(400);
    expect(await prisma.user.findUnique({ where: { email: 'a@example.com' } })).toBeNull();
  });

  test.each([
    ['missing', undefined, /enter your name/i],
    ['one letter', 'A', /at least 2/i],
    ['numbers only', '12345', /letters/i],
    ['symbols', 'Asha <script>', /letters/i],
    ['too long', 'A'.repeat(61), /too long/i],
    ['blank', '   ', /at least 2/i],
  ])('signup rejects a %s name with a clear message and does not use up the code', async (_, name, message) => {
    const { api } = makeApp();
    const s = await sendEmail(api, 'n@example.com');
    const r = await verifyEmail(api, { target: 'n@example.com', code: s.body.devCode, mode: 'signup', name });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(message);
    const ok = await verifyEmail(api, { target: 'n@example.com', code: s.body.devCode, mode: 'signup', name: 'Asha' });
    expect(ok.status).toBe(200); // the same code still works with a valid name
  });

  test('accepts real-world names: initials, hyphens, apostrophes and Indian scripts', async () => {
    const { api } = makeApp();
    for (const [i, name] of ['Anne-Marie O\'Neil', 'K. S. Ravi', 'ರವಿ ಕುಮಾರ್', 'श्रेया शर्मा'].entries()) {
      const email = `n${i}@example.com`;
      const s = await sendEmail(api, email);
      expect((await verifyEmail(api, { target: email, code: s.body.devCode, mode: 'signup', name })).status).toBe(200);
    }
  });

  test('an existing user logs in without a name; login for an unknown email says to sign up; signup for an existing one says to log in', async () => {
    const c = clock(); const { api } = makeApp({ now: c.now });
    await signup(api, 'e@example.com', 'Esha');
    c.advance(31);
    const s = await sendEmail(api, 'e@example.com', 'login');
    const login = await verifyEmail(api, { target: 'e@example.com', code: s.body.devCode, mode: 'login' });
    expect(login.status).toBe(200);
    expect(login.body.user.name).toBe('Esha');

    const s2 = await sendEmail(api, 'ghost@example.com', 'login');
    const nope = await verifyEmail(api, { target: 'ghost@example.com', code: s2.body.devCode, mode: 'login' });
    expect(nope.status).toBe(404);
    expect(nope.body.needsSignup).toBe(true);

    c.advance(31);
    const s3 = await sendEmail(api, 'e@example.com', 'signup');
    const dup = await verifyEmail(api, { target: 'e@example.com', code: s3.body.devCode, mode: 'signup', name: 'Someone Else' });
    expect(dup.status).toBe(409);
    expect(dup.body.exists).toBe(true);
  });

  test('sending a code does not reveal whether an account exists', async () => {
    const c = clock(); const { api } = makeApp({ now: c.now });
    await signup(api, 'known@example.com');
    c.advance(31);
    const a = await sendEmail(api, 'known@example.com', 'login');
    const b = await sendEmail(api, 'unknown@example.com', 'login');
    expect(a.status).toBe(b.status);
    expect(Object.keys(a.body).sort()).toEqual(Object.keys(b.body).sort());
  });

  test('rejects malformed and disposable emails before sending anything', async () => {
    const { api } = makeApp();
    expect((await sendEmail(api, 'not-an-email')).status).toBe(400);
    expect((await sendEmail(api, 'x@bad.test')).status).toBe(400);
    expect((await api.post('/api/auth/otp/send').send({ channel: 'fax', target: 'x' })).status).toBe(400);
  });
});

describe('OTP rules: expiry, single use, attempts, cooldown', () => {
  test('a code expires after 10 minutes', async () => {
    const c = clock(); const { api } = makeApp({ now: c.now });
    const s = await sendEmail(api, 'x@example.com');
    c.advance(9 * 60);
    const early = await verifyEmail(api, { target: 'x@example.com', code: '111111', mode: 'signup', name: 'Xavier' });
    expect(early.status).toBe(400); // wrong, but not expired yet
    expect(early.body.error).toMatch(/incorrect/i);
    c.advance(2 * 60);
    const late = await verifyEmail(api, { target: 'x@example.com', code: s.body.devCode, mode: 'signup', name: 'Xavier' });
    expect(late.status).toBe(400);
    expect(late.body.error).toMatch(/expired/i);
  });

  test('a code works exactly once', async () => {
    const c = clock(); const { api } = makeApp({ now: c.now });
    await signup(api, 'once@example.com');
    c.advance(31); // past the resend cooldown from the signup above
    const s = await sendEmail(api, 'once@example.com', 'login');
    const body = { target: 'once@example.com', code: s.body.devCode, mode: 'login' };
    const first = await verifyEmail(api, body);
    const again = await verifyEmail(api, body);
    expect(first.status).toBe(200);
    expect(again.status).toBe(400);
  });

  test('two requests racing with the same code: only one wins', async () => {
    const { api } = makeApp();
    const s = await sendEmail(api, 'race@example.com');
    const body = { target: 'race@example.com', code: s.body.devCode, mode: 'signup', name: 'Race Car' };
    const results = await Promise.all([verifyEmail(api, body), verifyEmail(api, body)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  });

  test('wrong codes are counted, then even the right code is refused until a new one is requested', async () => {
    const c = clock(); const { api } = makeApp({ now: c.now });
    const s = await sendEmail(api, 'try@example.com');
    const wrong = [];
    for (let i = 0; i < 5; i++) wrong.push(await verifyEmail(api, { target: 'try@example.com', code: '000000', mode: 'signup', name: 'Tia' }));
    expect(wrong[0].body.error).toMatch(/4 attempts left/);
    expect(wrong[3].body.error).toMatch(/1 attempt left/);
    const locked = await verifyEmail(api, { target: 'try@example.com', code: s.body.devCode, mode: 'signup', name: 'Tia' });
    expect(locked.status).toBe(429);
    c.advance(31);
    const fresh = await sendEmail(api, 'try@example.com');
    const ok = await verifyEmail(api, { target: 'try@example.com', code: fresh.body.devCode, mode: 'signup', name: 'Tia' });
    expect(ok.status).toBe(200);
  });

  test('resend cooldown: a second request within 30 seconds is refused, and a new code replaces the old one', async () => {
    const c = clock(); const { api } = makeApp({ now: c.now });
    const first = await sendEmail(api, 'cool@example.com');
    c.advance(10);
    const tooSoon = await sendEmail(api, 'cool@example.com');
    expect(tooSoon.status).toBe(429);
    expect(tooSoon.body.retryAfter).toBe(20);
    c.advance(21);
    const second = await sendEmail(api, 'cool@example.com');
    expect(second.status).toBe(200);
    expect(second.body.devCode).not.toBe(first.body.devCode);
    const old = await verifyEmail(api, { target: 'cool@example.com', code: first.body.devCode, mode: 'signup', name: 'Cool Cat' });
    expect(old.status).toBe(400); // the earlier code no longer works
    expect((await verifyEmail(api, { target: 'cool@example.com', code: second.body.devCode, mode: 'signup', name: 'Cool Cat' })).status).toBe(200);
  });

  test('at most 5 codes per address per hour', async () => {
    const c = clock(); const { api } = makeApp({ now: c.now });
    for (let i = 0; i < 5; i++) { expect((await sendEmail(api, 'cap@example.com')).status).toBe(200); c.advance(31); }
    const sixth = await sendEmail(api, 'cap@example.com');
    expect(sixth.status).toBe(429);
    expect(sixth.body.retryAfter).toBe(3600);
    c.advance(3600);
    expect((await sendEmail(api, 'cap@example.com')).status).toBe(200);
  });

  test('the IP rate limit stops OTP floods across different addresses', async () => {
    const { api } = makeApp({ limiterScale: 1, limiterOverrides: { otpSend: 3 } });
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await sendEmail(api, `flood${i}@example.com`)).status);
    expect(codes).toEqual([200, 200, 200, 429, 429]);
  });
});

describe('delivery and storage', () => {
  test('with email configured the code is mailed, never returned, and stored only as a hash', async () => {
    const { api, mails, prisma } = makeApp({ realMail: true });
    const s = await sendEmail(api, 'mail@example.com');
    expect(s.body.mode).toBe('smtp');
    expect(s.body.devCode).toBeUndefined();
    expect(mails).toHaveLength(1);
    const code = mails[0].text.match(/\b(\d{6})\b/)[1];
    expect(mails[0]).toMatchObject({ to: 'mail@example.com', subject: expect.stringMatching(/verification code/i) });
    const row = await prisma.otpCode.findUnique({ where: { channel_target: { channel: 'email', target: 'mail@example.com' } } });
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(code);
    expect((await verifyEmail(api, { target: 'mail@example.com', code, mode: 'signup', name: 'Mia' })).status).toBe(200);
  });

  test('if the email provider fails the user gets a clear error and no cooldown is started', async () => {
    const { api, services } = makeApp({ realMail: true });
    services.mail.sendMail = async () => { throw new Error('smtp down'); };
    const r = await sendEmail(api, 'f@example.com');
    expect(r.status).toBe(502);
    services.mail.sendMail = async () => {};
    expect((await sendEmail(api, 'f@example.com')).status).toBe(200);
  });

  test('production never shows a code on screen: without a real provider sending fails', async () => {
    const { api } = makeApp();
    process.env.NODE_ENV = 'production';
    try {
      const e = await sendEmail(api, 'p@example.com');
      expect(e.status).toBe(503);
      expect(e.body.devCode).toBeUndefined();
      const p = await api.post('/api/auth/otp/send').send({ channel: 'phone', target: '9876543210' });
      expect(p.status).toBe(503);
    } finally { process.env.NODE_ENV = 'test'; }
  });

  test('/config tells the client which delivery mode is active', async () => {
    const demo = makeApp(); const real = makeApp({ realMail: true });
    expect((await demo.api.get('/api/config')).body.otp).toMatchObject({ email: 'demo', phone: 'demo' });
    expect((await real.api.get('/api/config')).body.otp.email).toBe('smtp');
  });
});

describe('mobile OTP', () => {
  const sendPhone = (api, target, mode = 'signup') => api.post('/api/auth/otp/send').send({ channel: 'phone', target, mode });
  const verifyPhone = (api, body) => api.post('/api/auth/otp/verify').send({ channel: 'phone', ...body });

  test('signup with a mobile number needs the code and a valid name', async () => {
    const { api } = makeApp();
    const s = await sendPhone(api, '98765 43210');
    expect(s.body.devCode).toMatch(/^\d{6}$/);
    const noName = await verifyPhone(api, { target: '9876543210', code: s.body.devCode, mode: 'signup' });
    expect(noName.status).toBe(400);
    expect(noName.body.error).toMatch(/name/i);
    const ok = await verifyPhone(api, { target: '+919876543210', code: s.body.devCode, mode: 'signup', name: 'Ravi Kumar' });
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({ phone: '+919876543210', name: 'Ravi Kumar' });
  });

  test('an existing number logs in without a name, and the 30 second cooldown applies to phones too', async () => {
    const c = clock(); const { api } = makeApp({ now: c.now });
    const s = await sendPhone(api, '9876543210');
    await verifyPhone(api, { target: '9876543210', code: s.body.devCode, mode: 'signup', name: 'Ravi Kumar' });
    expect((await sendPhone(api, '9876543210', 'login')).status).toBe(429);
    c.advance(31);
    const again = await sendPhone(api, '9876543210', 'login');
    const login = await verifyPhone(api, { target: '9876543210', code: again.body.devCode, mode: 'login' });
    expect(login.status).toBe(200);
    expect(login.body.user.name).toBe('Ravi Kumar');
  });

  test('rejects bad numbers', async () => {
    const { api } = makeApp();
    expect((await sendPhone(api, '123')).status).toBe(400);
    expect((await sendPhone(api, 'abcdefghij')).status).toBe(400);
  });

  test('the older /auth/phone endpoints still work and now also require a name for new numbers', async () => {
    const { api } = makeApp();
    const s = await api.post('/api/auth/phone/send').send({ phone: '9876543210' });
    const noName = await api.post('/api/auth/phone/verify').send({ phone: '9876543210', code: s.body.devCode });
    expect(noName.status).toBe(400);
    const ok = await api.post('/api/auth/phone/verify').send({ phone: '9876543210', code: s.body.devCode, name: 'Ravi' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.name).toBe('Ravi');
  });

  test('Twilio mode: Twilio holds the code, we keep only cooldown state and still enforce one use', async () => {
    process.env.TWILIO_ACCOUNT_SID = 'AC1'; process.env.TWILIO_AUTH_TOKEN = 't'; process.env.TWILIO_VERIFY_SID = 'VA1';
    const calls = [];
    const realFetch = global.fetch;
    global.fetch = async (url, init) => { calls.push({ url, body: String(init.body) }); return { ok: true, json: async () => ({ status: String(init.body).includes('Code=246810') ? 'approved' : 'pending' }) }; };
    try {
      const { api } = makeApp();
      const s = await sendPhone(api, '9876543210');
      expect(s.body).toMatchObject({ ok: true, mode: 'twilio' });
      expect(s.body.devCode).toBeUndefined();
      expect(calls[0].url).toContain('/Verifications');
      const wrong = await verifyPhone(api, { target: '9876543210', code: '111111', mode: 'signup', name: 'Ravi' });
      expect(wrong.status).toBe(400);
      const ok = await verifyPhone(api, { target: '9876543210', code: '246810', mode: 'signup', name: 'Ravi' });
      expect(ok.status).toBe(200);
      expect((await verifyPhone(api, { target: '9876543210', code: '246810', mode: 'login' })).status).toBe(400); // nothing left to verify
    } finally { global.fetch = realFetch; delete process.env.TWILIO_ACCOUNT_SID; delete process.env.TWILIO_AUTH_TOKEN; delete process.env.TWILIO_VERIFY_SID; }
  });
});

describe('access control: verification cannot be bypassed', () => {
  test('an unverified account cannot get a session by password, refresh or Google-style paths', async () => {
    const { api, prisma } = makeApp();
    const u = await signup(api, 'u@example.com', 'Uma');
    const bcrypt = (await import('bcrypt')).default;
    await prisma.user.update({ where: { id: u.id }, data: { password: await bcrypt.hash('password123', 4), verified: false } });
    const login = await api.post('/api/auth/login').send({ email: 'u@example.com', password: 'password123' });
    expect(login.status).toBe(403);
    expect(login.body.needsVerify).toBe(true);
    expect(login.body.accessToken).toBeUndefined();
    const refresh = await api.post('/api/auth/refresh').send({ refreshToken: u.refresh });
    expect(refresh.status).toBe(401);
  });

  test('proving ownership with a code verifies a previously unverified account', async () => {
    const c = clock(); const { api, prisma } = makeApp({ now: c.now });
    const u = await signup(api, 'v@example.com', 'Vik');
    c.advance(31);
    await prisma.user.update({ where: { id: u.id }, data: { verified: false } });
    const s = await sendEmail(api, 'v@example.com', 'login');
    expect((await verifyEmail(api, { target: 'v@example.com', code: s.body.devCode, mode: 'login' })).status).toBe(200);
    expect((await prisma.user.findUnique({ where: { id: u.id } })).verified).toBe(true);
  });

  test('protected routes reject missing, garbage and forged tokens', async () => {
    const { api } = makeApp();
    const jwt = (await import('jsonwebtoken')).default;
    expect((await api.get('/api/transactions')).status).toBe(401);
    expect((await api.get('/api/transactions').set(auth('abc.def.ghi'))).status).toBe(401);
    expect((await api.get('/api/transactions').set(auth(jwt.sign({ id: 1 }, 'not-the-secret')))).status).toBe(401);
  });

  test('a user cannot mark themselves verified or change their email or phone through the profile endpoint', async () => {
    const { api, prisma } = makeApp();
    const u = await signup(api, 'p@example.com', 'Pia');
    await api.patch('/api/me').set(u.headers).send({ name: 'Pia Rao', verified: false, email: 'evil@example.com', phone: '+919999999999' });
    const row = await prisma.user.findUnique({ where: { id: u.id } });
    expect(row).toMatchObject({ name: 'Pia Rao', email: 'p@example.com', verified: true });
    expect(row.phone ?? null).toBeNull();
  });
});

describe('profile endpoint', () => {
  test('GET /me returns the signed-in user; PATCH validates the name', async () => {
    const { api } = makeApp();
    const u = await signup(api, 'me@example.com', 'Mina');
    const me = await api.get('/api/me').set(u.headers);
    expect(me.body).toMatchObject({ name: 'Mina', email: 'me@example.com', verified: true });
    expect(me.body.password).toBeUndefined();
    expect((await api.patch('/api/me').set(u.headers).send({ name: '1' })).status).toBe(400);
    expect((await api.patch('/api/me').set(u.headers).send({})).status).toBe(400);
    expect((await api.patch('/api/me').set(u.headers).send({ name: 'Mina Joshi' })).body.name).toBe('Mina Joshi');
    expect((await api.get('/api/me')).status).toBe(401);
  });
});

describe('logs never contain secrets', () => {
  test('a full signup, login and failed login writes useful events but no codes, tokens, passwords or raw contact details', async () => {
    const lines = [];
    log._setLevel('debug'); log._setSink((line) => lines.push(line));
    try {
      const { api } = makeApp();
      const s = await sendEmail(api, 'secret.person@example.com');
      await verifyEmail(api, { target: 'secret.person@example.com', code: '000000', mode: 'signup', name: 'Sec Ret' });
      const ok = await verifyEmail(api, { target: 'secret.person@example.com', code: s.body.devCode, mode: 'signup', name: 'Sec Ret' });
      await api.post('/api/auth/login').send({ email: 'secret.person@example.com', password: 'hunter2hunter2' });
      const all = lines.join('\n');
      for (const secret of [s.body.devCode, ok.body.accessToken, ok.body.refreshToken, 'hunter2hunter2', 'secret.person@example.com']) expect(all).not.toContain(secret);
      expect(all).toMatch(/otp\.sent/);
      expect(all).toMatch(/otp\.verify_failed/);
      expect(all).toMatch(/auth\.signup/);
      expect(all).toMatch(/auth\.login_failed/);
      expect(all).toMatch(/http\.request/);
      expect(all).toContain('s***@example.com'); // masked form is fine
    } finally { log._setLevel('silent'); }
  });
});
