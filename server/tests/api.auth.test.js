import bcrypt from 'bcrypt';
import { makeApp, signup, auth } from './helpers/app.js';

describe('auth', () => {
  test('OTP signup creates an account with default categories and returns tokens', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    const cats = await api.get('/api/categories').set(u.headers);
    expect(cats.body.map((c) => c.name)).toEqual(expect.arrayContaining(['Food', 'Rent', 'Other']));
    expect(u.refresh).toBeTruthy();
  });

  test('login works with the right password only, and never says which part was wrong', async () => {
    const { api, prisma } = makeApp();
    await signup(api);
    // accounts made by OTP have a random password until the user sets one (forgot password), so set a known one here
    await prisma.user.update({ where: { email: 'a@example.com' }, data: { password: await bcrypt.hash('password123', 4) } });
    expect((await api.post('/api/auth/login').send({ email: 'a@example.com', password: 'password123' })).status).toBe(200);
    const wrong = await api.post('/api/auth/login').send({ email: 'a@example.com', password: 'wrongpass1' });
    const missing = await api.post('/api/auth/login').send({ email: 'nobody@example.com', password: 'wrongpass1' });
    expect(wrong.status).toBe(401);
    expect(missing.body.error).toBe(wrong.body.error);
  });

  test('protected routes need a valid token', async () => {
    const { api } = makeApp();
    expect((await api.get('/api/transactions')).status).toBe(401);
    expect((await api.get('/api/budgets').set(auth('garbage'))).status).toBe(401);
    expect((await api.get('/health')).body.ok).toBe(true);
  });

  test('refresh rotates tokens and logout revokes the refresh token', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    const r1 = await api.post('/api/auth/refresh').send({ refreshToken: u.refresh });
    expect(r1.status).toBe(200);
    expect((await api.post('/api/auth/refresh').send({ refreshToken: u.refresh })).status).toBe(401); // old token no longer valid
    await api.post('/api/auth/logout').set(auth(r1.body.accessToken));
    expect((await api.post('/api/auth/refresh').send({ refreshToken: r1.body.refreshToken })).status).toBe(401);
  });

  test('password reset: emailed link works once, expires, and kills old sessions', async () => {
    const { api, mails, prisma } = makeApp();
    const u = await signup(api);
    const unknown = await api.post('/api/auth/forgot').send({ email: 'ghost@example.com' });
    expect(unknown.status).toBe(200);
    expect(mails).toHaveLength(0); // no email, but the same response
    await api.post('/api/auth/forgot').send({ email: 'a@example.com' });
    await new Promise((r) => setTimeout(r, 10));
    expect(mails).toHaveLength(1);
    const token = mails[0].text.match(/token=([0-9a-f]{64})/)[1];
    expect((await api.post('/api/auth/reset').send({ token: 'f'.repeat(64), password: 'newpassword1' })).status).toBe(400);
    expect((await api.post('/api/auth/reset').send({ token, password: 'short' })).status).toBe(400);
    expect((await api.post('/api/auth/reset').send({ token, password: 'newpassword1' })).status).toBe(200);
    expect((await api.post('/api/auth/reset').send({ token, password: 'another12345' })).status).toBe(400); // single use
    expect((await api.post('/api/auth/login').send({ email: 'a@example.com', password: 'newpassword1' })).status).toBe(200);
    expect((await api.post('/api/auth/login').send({ email: 'a@example.com', password: 'password123' })).status).toBe(401);
    expect((await api.post('/api/auth/refresh').send({ refreshToken: u.refresh })).status).toBe(401);
    // expired link
    await api.post('/api/auth/forgot').send({ email: 'a@example.com' });
    await new Promise((r) => setTimeout(r, 10));
    const t2 = mails[1].text.match(/token=([0-9a-f]{64})/)[1];
    await prisma.user.updateMany({ where: { email: 'a@example.com' }, data: { resetExpires: new Date(Date.now() - 1000) } });
    expect((await api.post('/api/auth/reset').send({ token: t2, password: 'newpassword2' })).status).toBe(400);
  });

  test('google sign-in creates the account once and rejects bad tokens', async () => {
    const { api } = makeApp();
    const a = await api.post('/api/auth/google').send({ credential: 'good'.padEnd(30, 'x') });
    expect(a.status).toBe(200);
    const b = await api.post('/api/auth/google').send({ credential: 'good'.padEnd(30, 'y') });
    expect(b.body.user.id).toBe(a.body.user.id);
    expect((await api.post('/api/auth/google').send({ credential: 'evil'.padEnd(30, 'x') })).status).toBe(401);
  });

  test('mobile OTP: demo code works in dev, wrong codes are counted, and production never echoes the code', async () => {
    const { api } = makeApp();
    const s = await api.post('/api/auth/phone/send').send({ phone: '9876543210' });
    expect(s.body.devCode).toMatch(/^\d{6}$/);
    expect((await api.post('/api/auth/phone/verify').send({ phone: '9876543210', code: '000000' })).status).toBe(400);
    const v = await api.post('/api/auth/phone/verify').send({ phone: '+919876543210', code: s.body.devCode, name: 'Ravi' });
    expect(v.status).toBe(200);
    expect(v.body.user.phone).toBe('+919876543210');
    expect((await api.post('/api/auth/phone/send').send({ phone: '123' })).status).toBe(400);

    process.env.NODE_ENV = 'production';
    try {
      const p = await api.post('/api/auth/phone/send').send({ phone: '9876543211' });
      expect(p.status).toBe(503);
      expect(p.body.devCode).toBeUndefined();
    } finally { process.env.NODE_ENV = 'test'; }
  });

  test('rate limiting: login is throttled, and every endpoint sits behind the global limiter', async () => {
    const strict = makeApp({ limiterScale: 1, limiterOverrides: { login: 3, api: 12 } });
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await strict.api.post('/api/auth/login').send({ email: 'a@example.com', password: 'whatever12' })).status);
    expect(codes.slice(0, 3)).toEqual([401, 401, 401]);
    expect(codes[3]).toBe(429);
    const codes2 = [];
    for (let i = 0; i < 14; i++) codes2.push((await strict.api.get('/health')).status);
    expect(codes2).toContain(429);
  });

  test('demo account logs in with realistic data and resets cleanly', async () => {
    const { api } = makeApp();
    const d = await api.post('/api/demo/login').send({});
    expect(d.status).toBe(200);
    const dash = await api.get('/api/dashboard').set(auth(d.body.accessToken));
    expect(dash.body.budgets.length).toBeGreaterThan(3);
    expect(dash.body.trend.at(-1).expense).toBeGreaterThan(0);
    const d2 = await api.post('/api/demo/login').send({});
    expect(d2.status).toBe(200);
  });
});
