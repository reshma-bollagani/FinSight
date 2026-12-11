import { makeApp, signup, auth, categoryId } from './helpers/app.js';

const today = () => new Date().toISOString().slice(0, 10);
const ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const addTx = (api, u, body) => api.post('/api/transactions').set(u.headers).send({ type: 'expense', date: today(), ...body });
const settle = () => new Promise((r) => setTimeout(r, 40));

describe('claim verification in the assistant', () => {
  test('a clean answer is marked verified', async () => {
    const m = makeApp({ chatWithTools: async () => 'You have spent ₹600 so far.' });
    const u = await signup(m.api);
    await addTx(m.api, u, { amount: 600, description: 'Lunch' });
    const r = await m.api.post('/api/chat').set(u.headers).send({ message: 'how much did I spend?' });
    expect(r.body.verification).toMatchObject({ ok: true, unsupported: [] });
    expect(r.body.verification.checked).toBeGreaterThan(0);
  });

  test('an invented number triggers one correction request, and the corrected answer is used', async () => {
    const replies = ['You spent ₹9,999 this month.', 'You spent ₹600 this month.'];
    const prompts = [];
    const m = makeApp({ chatWithTools: async ({ contents }) => { prompts.push(contents.at(-1).parts[0].text); return replies.shift(); } });
    const u = await signup(m.api);
    await addTx(m.api, u, { amount: 600, description: 'Lunch' });
    const r = await m.api.post('/api/chat').set(u.headers).send({ message: 'how much?' });
    expect(r.body.reply).toBe('You spent ₹600 this month.');
    expect(r.body.verification).toMatchObject({ ok: true, retried: true });
    expect(prompts[1]).toMatch(/₹9,999/);
  });

  test('if the model keeps inventing figures the answer is flagged, not hidden', async () => {
    const m = makeApp({ chatWithTools: async () => 'You spent ₹9,999.' });
    const u = await signup(m.api);
    const r = await m.api.post('/api/chat').set(u.headers).send({ message: 'how much?' });
    expect(r.body.verification).toMatchObject({ ok: false, unsupported: ['₹9,999'] });
    expect(r.body.reply).toContain('9,999');
  });

  test('figures that came from a tool result count as evidence', async () => {
    const m = makeApp({ chatWithTools: async ({ runTool }) => { const t = await runTool('check_affordability', { amount: 4000, balance: 20000 }); return `Verdict ${t.verdict}: you would have ₹${t.spareAfterPurchase} spare.`; } });
    const u = await signup(m.api);
    const r = await m.api.post('/api/chat').set(u.headers).send({ message: 'can I afford 4000?' });
    expect(r.body.verification.ok).toBe(true);
    expect(r.body.reply).toMatch(/safe|tight/);
  });

  test('a reworded explanation that changes a number is discarded, so only computed text is shown', async () => {
    const lastMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
    const m = makeApp({ aiText: 'You spent ₹77,777 more than last month.' });
    const u = await signup(m.api);
    await addTx(m.api, u, { amount: 100, description: 'Old dinner', date: lastMonth });
    await addTx(m.api, u, { amount: 700, description: 'Big dinner' });
    const e = await m.api.get('/api/explain').set(u.headers);
    expect(e.body.narrative).toBeNull();
    expect(e.body.verified).toBe(false);
    expect(e.body.headline).toBeTruthy();
    const ok = makeApp({ aiText: 'A calm month.' });
    const u2 = await signup(ok.api);
    await addTx(ok.api, u2, { amount: 100, description: 'Old dinner', date: lastMonth });
    await addTx(ok.api, u2, { amount: 700, description: 'Big dinner' });
    expect((await ok.api.get('/api/explain').set(u2.headers)).body.verified).toBe(true);
  });

  test('insights drop an AI summary with an invented figure and keep the rule-based ones', async () => {
    const m = makeApp({ aiText: 'You overspent by ₹55,555.' });
    const u = await signup(m.api);
    await addTx(m.api, u, { amount: 700, description: 'Dinner' });
    const r = await m.api.get('/api/insights').set(u.headers);
    expect(r.body.summary).toBeNull();
    expect(r.body.source).toBe('rules');
    expect(r.body.insights.length).toBeGreaterThan(0);
  });
});

describe('affordability simulator', () => {
  async function seeded() {
    const m = makeApp();
    const u = await signup(m.api);
    await addTx(m.api, u, { type: 'income', amount: 80000, description: 'Salary', date: ago(20) });
    await addTx(m.api, u, { amount: 20000, description: 'Rent', date: ago(15) });
    return { ...m, u };
  }
  test('safe / tight / not affordable against a stated balance, with the working shown', async () => {
    const { api, u } = await seeded();
    const post = (body) => api.post('/api/affordability').set(u.headers).send(body);
    expect((await post({ amount: 5000, balance: 100000 })).body).toMatchObject({ verdict: 'safe', balanceEstimated: false, free: 100000, after: 95000 });
    expect((await post({ amount: 95000, balance: 100000 })).body.verdict).toBe('tight');
    const no = (await post({ amount: 120000, balance: 100000 })).body;
    expect(no.verdict).toBe('not_affordable');
    expect(no.summary).toMatch(/Not right now/);
  });
  test('without a balance it estimates one from income minus spending and says so', async () => {
    const { api, u } = await seeded();
    const r = (await api.post('/api/affordability').set(u.headers).send({ amount: 10000 })).body;
    expect(r.balance).toBe(60000);
    expect(r.balanceEstimated).toBe(true);
    expect(r.assumptions.join(' ')).toMatch(/estimated/);
  });
  test('upcoming recurring bills and goal savings are reserved', async () => {
    const { api, u } = await seeded();
    const rent = await categoryId(api, u, 'Rent');
    await api.post('/api/recurring').set(u.headers).send({ type: 'expense', amount: 15000, description: 'Rent', categoryId: rent, frequency: 'monthly', nextRun: new Date(Date.now() + 5 * 864e5).toISOString() });
    await api.post('/api/recurring').set(u.headers).send({ type: 'expense', amount: 999, description: 'Far future', categoryId: rent, frequency: 'monthly', nextRun: new Date(Date.now() + 50 * 864e5).toISOString() });
    await api.post('/api/goals').set(u.headers).send({ name: 'Trip', target: 12000, deadline: new Date(Date.now() + 100 * 864e5).toISOString() });
    const r = (await api.post('/api/affordability').set(u.headers).send({ amount: 1000, balance: 50000, buffer: 5000 })).body;
    expect(r.obligations).toBe(15000);
    expect(r.goalsReserved).toBeGreaterThan(0);
    expect(r.goalImpacts[0].name).toBe('Trip');
    expect(r.free).toBe(50000 - 15000 - r.goalsReserved);
  });
  test('validates input', async () => {
    const { api, u } = await seeded();
    for (const body of [{}, { amount: -1 }, { amount: 0 }, { amount: 'x' }, { amount: 5, balance: -3 }, { amount: 1e12 }]) expect((await api.post('/api/affordability').set(u.headers).send(body)).status).toBe(400);
    expect((await api.post('/api/affordability').send({ amount: 5 })).status).toBe(401);
  });
});

describe('cash-flow forecast endpoint', () => {
  test('returns 30/60/90 day outlooks and upcoming scheduled items', async () => {
    const m = makeApp();
    const u = await signup(m.api);
    for (let i = 1; i <= 30; i++) await addTx(m.api, u, { amount: 400 + (i % 5) * 50, description: `Spend ${i}`, date: ago(i) });
    const bills = await categoryId(m.api, u, 'Bills');
    await m.api.post('/api/recurring').set(u.headers).send({ type: 'expense', amount: 1500, description: 'Broadband', categoryId: bills, frequency: 'monthly', nextRun: new Date(Date.now() + 3 * 864e5).toISOString() });
    const r = (await m.api.get('/api/forecast/cashflow?balance=50000').set(u.headers)).body;
    expect(r.horizons.map((h) => h.day)).toEqual([30, 60, 90]);
    expect(r.horizons[0].scheduledOut).toBe(1500);
    expect(r.horizons[2].balance).toBeLessThan(r.horizons[0].balance);
    expect(r.upcoming[0]).toMatchObject({ description: 'Broadband', amount: 1500 });
    expect(r.balanceEstimated).toBe(false);
    expect((await m.api.get('/api/forecast/cashflow').set(u.headers)).body.balanceEstimated).toBe(true);
    expect((await m.api.get('/api/forecast/cashflow?balance=-4').set(u.headers)).status).toBe(400);
  });
});

describe('recurring detection endpoint', () => {
  test('finds untracked subscriptions and stops suggesting them once tracked', async () => {
    const m = makeApp();
    const u = await signup(m.api);
    for (const n of [95, 65, 35, 5]) await addTx(m.api, u, { amount: 649, description: 'Netflix', date: ago(n) });
    for (const n of [90, 60]) await addTx(m.api, u, { amount: 120, description: 'Spotify', date: ago(n) });
    let found = (await m.api.get('/api/recurring/detect').set(u.headers)).body;
    expect(found.map((f) => f.description)).toEqual(['Netflix']);
    expect(found[0]).toMatchObject({ frequency: 'monthly', amount: 649 });
    await m.api.post('/api/recurring').set(u.headers).send({ type: 'expense', amount: 649, description: 'Netflix', categoryId: found[0].categoryId, frequency: 'monthly', nextRun: new Date(Date.now() + 25 * 864e5).toISOString() });
    found = (await m.api.get('/api/recurring/detect').set(u.headers)).body;
    expect(found).toEqual([]);
  });
});

describe('unusual spending', () => {
  async function withHistory() {
    const m = makeApp();
    const u = await signup(m.api);
    const food = await categoryId(m.api, u, 'Food');
    for (const [n, amt] of [[40, 400], [30, 450], [20, 380], [10, 420]]) await addTx(m.api, u, { amount: amt, description: `Meal ${n}`, date: ago(n), categoryId: food });
    return { ...m, u, food };
  }
  test('a large charge is flagged immediately, notified once, and can be reviewed', async () => {
    const { api, u, food, mails } = await withHistory();
    const big = (await addTx(api, u, { amount: 6500, description: 'Fancy dinner', categoryId: food })).body;
    await settle();
    expect(mails.filter((x) => /Unusually large/.test(x.subject))).toHaveLength(1);
    const list = (await api.get('/api/anomalies').set(u.headers)).body;
    const large = list.items.find((a) => a.type === 'large');
    expect(list.items.map((a) => a.type).sort()).toEqual(['large', 'spike']); // the same purchase also pushes Food far above its usual month
    expect(large).toMatchObject({ status: 'new', transactionId: big.id });
    expect(large.transaction.description).toBe('Fancy dinner');
    expect((await api.post('/api/anomalies/scan').set(u.headers)).body).toEqual({ created: 0, total: 2 }); // no duplicates on rescan
    expect((await api.patch(`/api/anomalies/${large.id}`).set(u.headers).send({ status: 'dismissed' })).status).toBe(200);
    await api.post('/api/anomalies/scan').set(u.headers);
    const after = (await api.get('/api/anomalies').set(u.headers)).body;
    expect(after.counts).toMatchObject({ new: 1, dismissed: 1 }); // a dismissed finding stays dismissed
    expect((await api.get('/api/anomalies?status=new').set(u.headers)).body.items.map((a) => a.type)).toEqual(['spike']);
    expect((await api.get('/api/anomalies?status=bogus').set(u.headers)).status).toBe(400);
    expect((await api.patch(`/api/anomalies/${large.id}`).set(u.headers).send({ status: 'bogus' })).status).toBe(400);
  });
  test('a duplicate charge is caught, and deleting the transaction removes the finding', async () => {
    const { api, u } = await withHistory();
    await addTx(api, u, { amount: 640, description: 'Dominos' });
    const second = (await addTx(api, u, { amount: 640, description: 'Dominos' })).body;
    await settle();
    const items = (await api.get('/api/anomalies').set(u.headers)).body.items;
    expect(items.map((a) => a.type)).toEqual(['duplicate']);
    await api.delete(`/api/transactions/${second.id}`).set(u.headers);
    expect((await api.get('/api/anomalies').set(u.headers)).body.items).toHaveLength(0);
  });
  test("other users' findings are invisible and cannot be changed", async () => {
    const { api, u, food } = await withHistory();
    const b = await signup(api, 'other@example.com');
    await addTx(api, u, { amount: 7000, description: 'Fancy dinner', categoryId: food });
    await settle();
    const mine = (await api.get('/api/anomalies').set(u.headers)).body.items[0];
    expect((await api.get('/api/anomalies').set(b.headers)).body.items).toEqual([]);
    expect((await api.patch(`/api/anomalies/${mine.id}`).set(b.headers).send({ status: 'dismissed' })).status).toBe(404);
    expect((await api.get('/api/anomalies').set(u.headers)).body.items[0].status).toBe('new');
  });
});

describe('essential categories', () => {
  test('rent, bills and health start as essentials and can be toggled', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    const cats = (await api.get('/api/categories').set(u.headers)).body;
    expect(cats.filter((c) => c.essential).map((c) => c.name).sort()).toEqual(['Bills', 'Health', 'Rent']);
    const food = cats.find((c) => c.name === 'Food');
    expect((await api.patch(`/api/categories/${food.id}`).set(u.headers).send({ essential: true })).body.essential).toBe(true);
    expect((await api.patch(`/api/categories/${food.id}`).set(u.headers).send({ essential: 'yes' })).status).toBe(400);
  });
  test('cannot change another user’s category', async () => {
    const { api } = makeApp();
    const a = await signup(api, 'a@example.com'), b = await signup(api, 'b@example.com');
    const food = (await api.get('/api/categories').set(a.headers)).body.find((c) => c.name === 'Food');
    expect((await api.patch(`/api/categories/${food.id}`).set(b.headers).send({ essential: true })).status).toBe(404);
    expect((await api.get('/api/categories').set(a.headers)).body.find((c) => c.name === 'Food').essential).toBe(false);
  });
  test('advice for an over-budget essential says raise the budget, not cut it, and the assistant is told', async () => {
    let system = '';
    const m = makeApp({ chatWithTools: async (o) => { system = o.system; return 'ok'; } });
    const u = await signup(m.api);
    const rent = await categoryId(m.api, u, 'Rent'), shop = await categoryId(m.api, u, 'Shopping');
    for (const c of [rent, shop]) await m.api.put('/api/budgets').set(u.headers).send({ categoryId: c, amount: 1000 });
    await addTx(m.api, u, { amount: 1500, description: 'Landlord', categoryId: rent });
    await addTx(m.api, u, { amount: 1500, description: 'Mall', categoryId: shop });
    const ins = (await m.api.get('/api/insights').set(u.headers)).body.insights;
    expect(ins.find((i) => /Rent is over/.test(i.title)).body).toMatch(/essential/);
    expect(ins.find((i) => /Rent is over/.test(i.title)).body).not.toMatch(/Pausing/);
    expect(ins.find((i) => /Shopping is over/.test(i.title)).body).toMatch(/Pausing shopping/);
    await m.api.post('/api/chat').set(u.headers).send({ message: 'where can I cut?' });
    expect(system).toMatch(/ESSENTIAL CATEGORIES.*Bills, Health, Rent|ESSENTIAL CATEGORIES.*Rent/);
  });
});

describe('monthly review endpoint', () => {
  test('computes last month’s review with a verified narrative', async () => {
    const m = makeApp({ aiText: 'A steady month overall.' });
    const u = await signup(m.api);
    const now = new Date(), prev = (back) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 10)).toISOString().slice(0, 10);
    const ym = prev(1).slice(0, 7);
    await addTx(m.api, u, { type: 'income', amount: 50000, description: 'Salary', date: prev(1) });
    await addTx(m.api, u, { amount: 4000, description: 'Dinner', date: prev(1) });
    await addTx(m.api, u, { amount: 1000, description: 'Dinner', date: prev(2) });
    const r = (await m.api.get('/api/review').set(u.headers)).body;
    expect(r).toMatchObject({ month: ym, income: 50000, spending: 4000, net: 46000, verified: true });
    expect(r.shifts[0]).toMatchObject({ category: 'Food', delta: 3000 });
    expect((await m.api.get('/api/review?month=2026-13').set(u.headers)).status).toBe(400);
    const empty = (await m.api.get('/api/review?month=2020-01').set(u.headers)).body;
    expect(empty.narrative).toBeNull();
  });
});

describe('demo account shows the new features', () => {
  test('has detectable subscriptions, anomalies and a forecast', async () => {
    const { api } = makeApp();
    const d = await api.post('/api/demo/login').send({});
    const h = auth(d.body.accessToken);
    expect((await api.post('/api/anomalies/scan').set(h)).body.total).toBeGreaterThan(0);
    const found = (await api.get('/api/recurring/detect').set(h)).body.map((x) => x.description);
    expect(found).toEqual(expect.arrayContaining(['Airtel broadband', 'Electricity bill']));
    expect((await api.get('/api/forecast/cashflow').set(h)).body.horizons).toHaveLength(3);
  });
});
