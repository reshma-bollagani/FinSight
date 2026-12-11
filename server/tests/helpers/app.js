import request from 'supertest';
import { createFakePrisma } from './fakePrisma.js';

process.env.JWT_SECRET = 'test_access_secret_0123456789abcdef0123';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_0123456789abcdef01';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
process.env.GOOGLE_CLIENT_ID = 'test-client';
process.env.CRON_SECRET = 'cron_secret_for_tests';
process.env.DEMO_ENABLED = 'true';
process.env.OTP_DEV_ECHO = 'true';
process.env.GEMINI_API_KEY = 'test-key';

const { createApp } = await import('../../src/app.js');

// Real routes + fake database + fake AI + captured email: the whole API runs without MySQL or the internet.
export function makeApp(opts = {}) {
  const prisma = createFakePrisma();
  const mails = [];
  const calls = [];
  const ai = {
    generateText: async (p) => { calls.push(p); return opts.aiText ?? 'Friendly summary.'; },
    candidateModels: async () => ['gemini-test'],
    readReceipt: opts.readReceipt ?? (async () => ({ merchant: 'Cafe Moka', total: 345.5, date: '2026-10-10', currency: 'INR' })),
    chatWithTools: opts.chatWithTools ?? (async () => 'Here is your answer.'),
  };
  const { app, jobs, services } = createApp({
    prisma, ai, now: opts.now,
    // By default email is in demo mode (the code comes back in the response). `realMail: true` delivers codes to `mails`, like SMTP would.
    mail: { mode: () => (opts.realMail ? 'smtp' : 'off'), sendMail: async (to, subject, text) => { mails.push({ to, subject, text }); } },
    emailCheck: async (e) => (e.endsWith('@bad.test') ? 'That email domain cannot receive mail' : null),
    verifyGoogle: async (c) => { if (c.startsWith('good')) return { email: 'g@example.com', email_verified: true, name: 'Gee' }; throw new Error('bad'); },
    webpush: opts.webpush ?? null,
    limiterScale: opts.limiterScale ?? 1000,
    limiterOverrides: opts.limiterOverrides,
  });
  const api = request(app);
  return { app, api, prisma, mails, aiCalls: calls, jobs, services };
}

export const auth = (t) => ({ Authorization: `Bearer ${t}` });

// Creates an account the only way that is allowed now: prove the email with a one-time code.
export async function signup(api, email = 'a@example.com', name = 'Asha') {
  const sent = await api.post('/api/auth/otp/send').send({ channel: 'email', target: email, mode: 'signup' });
  if (sent.status !== 200) throw new Error(`otp send failed: ${sent.status} ${JSON.stringify(sent.body)}`);
  const r = await api.post('/api/auth/otp/verify').send({ channel: 'email', target: email, code: sent.body.devCode, mode: 'signup', name });
  if (r.status !== 200) throw new Error(`signup failed: ${r.status} ${JSON.stringify(r.body)}`);
  return { token: r.body.accessToken, refresh: r.body.refreshToken, id: r.body.user.id, headers: auth(r.body.accessToken) };
}

export async function categoryId(api, who, name) {
  const cats = (await api.get('/api/categories').set(who.headers)).body;
  return cats.find((c) => c.name === name).id;
}
