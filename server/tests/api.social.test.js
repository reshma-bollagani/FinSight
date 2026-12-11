import { jest } from '@jest/globals';
import { makeApp, signup, auth, categoryId } from './helpers/app.js';

const today = () => new Date().toISOString().slice(0, 10);

describe('households (shared budgets)', () => {
  test('create, join, share only flagged transactions, balances, leave', async () => {
    const { api } = makeApp();
    const a = await signup(api, 'a@example.com', 'Asha'), b = await signup(api, 'b@example.com', 'Ben'), c = await signup(api, 'c@example.com', 'Cara');
    expect((await api.get('/api/household').set(a.headers)).body.household).toBeNull();
    const made = await api.post('/api/household').set(a.headers).send({ name: 'Flat 4B' });
    expect(made.status).toBe(200);
    const code = made.body.household.inviteCode;
    expect((await api.post('/api/household').set(a.headers).send({ name: 'Again' })).status).toBe(409);
    expect((await api.post('/api/household/join').set(b.headers).send({ code: 'WRONG1' })).status).toBe(404);
    expect((await api.post('/api/household/join').set(b.headers).send({ code: code.toLowerCase() })).status).toBe(200);
    await api.put('/api/household/budget').set(a.headers).send({ category: 'Food', amount: 4000 });
    const aFood = await categoryId(api, a, 'Food'), bFood = await categoryId(api, b, 'Food');
    await api.post('/api/transactions').set(a.headers).send({ type: 'expense', amount: 3000, description: 'Groceries', date: today(), categoryId: aFood, shared: true });
    await api.post('/api/transactions').set(b.headers).send({ type: 'expense', amount: 1000, description: 'Pizza night', date: today(), categoryId: bFood, shared: true });
    await api.post('/api/transactions').set(b.headers).send({ type: 'expense', amount: 777, description: 'Ben private haircut', date: today(), categoryId: bFood });
    const s = (await api.get('/api/household').set(a.headers)).body;
    expect(s.total).toBe(4000);
    expect(s.budgets[0]).toMatchObject({ category: 'Food', spent: 4000, pct: 100 });
    expect(JSON.stringify(s)).not.toContain('haircut');
    expect(s.members.find((m) => m.name === 'Asha').balance).toBe(1000);
    expect(s.members.find((m) => m.name === 'Ben').balance).toBe(-1000);
    // an outsider sees nothing
    expect((await api.get('/api/household').set(c.headers)).body.household).toBeNull();
    expect((await api.post('/api/household/leave').set(b.headers)).status).toBe(200);
    expect((await api.get('/api/household').set(b.headers)).body.household).toBeNull();
    expect((await api.post('/api/household/leave').set(b.headers)).status).toBe(404);
  });
});

describe('push notifications', () => {
  test('subscribe, receive an alert, and drop dead subscriptions', async () => {
    process.env.VAPID_PUBLIC_KEY = 'pub'; process.env.VAPID_PRIVATE_KEY = 'priv';
    const sent = [];
    const webpush = { setVapidDetails: jest.fn(), sendNotification: jest.fn(async (sub, payload) => { if (sub.endpoint.includes('dead')) throw Object.assign(new Error('gone'), { statusCode: 410 }); sent.push(JSON.parse(payload)); }) };
    const { api, prisma } = makeApp({ webpush });
    const u = await signup(api, 'p@example.com');
    const sub = (e) => ({ endpoint: `https://push.example/${e}`, keys: { p256dh: 'k'.repeat(20), auth: 'a'.repeat(10) } });
    expect((await api.get('/api/push/key').set(u.headers)).body.publicKey).toBe('pub');
    expect((await api.post('/api/push/subscribe').set(u.headers).send({ endpoint: 'nope' })).status).toBe(400);
    expect((await api.post('/api/push/subscribe').set(u.headers).send(sub('live'))).status).toBe(200);
    await api.post('/api/push/subscribe').set(u.headers).send(sub('live')); // idempotent
    await api.post('/api/push/subscribe').set(u.headers).send(sub('dead'));
    expect(await prisma.pushSubscription.count({})).toBe(2);
    const food = await categoryId(api, u, 'Food');
    await api.put('/api/budgets').set(u.headers).send({ categoryId: food, amount: 1000 });
    await api.post('/api/transactions').set(u.headers).send({ type: 'expense', amount: 900, description: 'Swiggy', date: today(), categoryId: food });
    await new Promise((r) => setTimeout(r, 40));
    expect(sent.some((p) => /budget is at/.test(p.title))).toBe(true);
    expect(await prisma.pushSubscription.count({})).toBe(1); // 410 removed
    expect((await api.post('/api/push/test').set(u.headers)).body.sent).toBe(1);
    await api.post('/api/push/unsubscribe').set(u.headers).send({ endpoint: sub('live').endpoint });
    expect((await api.post('/api/push/test').set(u.headers)).status).toBe(400);
    delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY;
  });

  test('without VAPID keys push is cleanly off', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    expect((await api.get('/api/push/key').set(u.headers)).body.publicKey).toBe('');
    expect((await api.post('/api/push/subscribe').set(u.headers).send({ endpoint: 'https://x.example/1', keys: { p256dh: 'k', auth: 'a' } })).status).toBe(503);
  });
});

describe('scheduler', () => {
  test('/api/cron/run needs the secret and runs every job', async () => {
    const { api } = makeApp();
    expect((await api.post('/api/cron/run')).status).toBe(401);
    expect((await api.post('/api/cron/run').set('x-cron-secret', 'wrong')).status).toBe(401);
    const ok = await api.post('/api/cron/run').set('x-cron-secret', process.env.CRON_SECRET);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ recurring: 0, weekly: 0 });
  });

  test('weekly summary catches up after downtime, sends once per week, and survives restarts', async () => {
    const { api, jobs, prisma, mails } = makeApp({ now: () => new Date('2026-10-14T10:00:00Z') }); // a Wednesday
    const u = await signup(api, 'w@example.com');
    const food = await categoryId(api, u, 'Food');
    await prisma.transaction.create({ data: { userId: u.id, categoryId: food, type: 'expense', amount: 640, description: 'Swiggy', date: new Date('2026-10-12T12:00:00Z') } });
    await prisma.user.update({ where: { id: u.id }, data: { lastWeeklySent: new Date('2026-10-05T03:00:00Z') } }); // last sent a week ago, so Monday was missed
    expect(await jobs.runWeekly()).toBe(1);
    expect(mails.at(-1).subject).toMatch(/weekly/i);
    expect(await jobs.runWeekly()).toBe(0); // not twice
  });

  test('recurring catch-up creates every missed payment exactly once', async () => {
    const now = new Date('2026-10-14T10:00:00Z');
    const { api, jobs, prisma } = makeApp({ now: () => now });
    const u = await signup(api, 'r@example.com');
    const bills = await categoryId(api, u, 'Bills');
    await prisma.recurringRule.create({ data: { userId: u.id, categoryId: bills, type: 'expense', amount: 100, description: 'Weekly thing', frequency: 'weekly', nextRun: new Date('2026-09-23T00:00:00Z'), dayOfMonth: 23 } });
    expect(await jobs.runRecurring()).toBe(4); // Sep 23, Sep 30, Oct 7, Oct 14
    expect(await jobs.runRecurring()).toBe(0);
    expect(await prisma.transaction.count({ where: { userId: u.id } })).toBe(4);
  });
});
