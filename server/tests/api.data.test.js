import { makeApp, signup, auth, categoryId } from './helpers/app.js';

const today = () => new Date().toISOString().slice(0, 10);
const addTx = (api, u, body) => api.post('/api/transactions').set(u.headers).send({ type: 'expense', date: today(), ...body });

describe('transactions', () => {
  test('create, list with filters and pagination, update, delete', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    const food = await categoryId(api, u, 'Food');
    for (let i = 1; i <= 5; i++) expect((await addTx(api, u, { amount: i * 10, description: `Lunch ${i}`, categoryId: food })).status).toBe(200);
    const list = await api.get('/api/transactions?limit=2&page=2').set(u.headers);
    expect(list.body.items).toHaveLength(2);
    expect(list.body.total).toBe(5);
    expect(list.body.pages).toBe(3);
    expect((await api.get('/api/transactions?q=lunch 3').set(u.headers)).body.total).toBe(1);
    const id = list.body.items[0].id;
    const upd = await api.put(`/api/transactions/${id}`).set(u.headers).send({ type: 'expense', amount: 99.5, description: 'Edited', date: today() });
    expect(upd.body.amount).toBe(99.5);
    expect((await api.delete(`/api/transactions/${id}`).set(u.headers)).status).toBe(200);
    expect((await api.get('/api/transactions').set(u.headers)).body.total).toBe(4);
  });

  test('input validation on every field', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    const bad = [
      { amount: -5, description: 'x' }, { amount: 0, description: 'x' }, { amount: 'abc', description: 'x' }, { amount: 5e10, description: 'x' },
      { amount: 5, description: '' }, { amount: 5, description: 'y'.repeat(121) }, { amount: 5, description: 'x', date: 'not-a-date' }, { amount: 5, description: 'x', type: 'loan' },
      { amount: 5, description: 'x', categoryId: 999999 },
    ];
    for (const b of bad) expect((await addTx(api, u, b)).status).toBe(400);
    expect((await api.get('/api/transactions?limit=100000').set(u.headers)).status).toBe(400);
    expect((await api.get('/api/transactions?page=-1').set(u.headers)).status).toBe(400);
    expect((await api.get('/api/transactions?type=hack').set(u.headers)).status).toBe(400);
    expect((await api.delete('/api/transactions/abc').set(u.headers)).status).toBe(400);
    expect((await api.get('/api/budgets?month=2026-13').set(u.headers)).status).toBe(400);
    expect((await api.post('/api/transactions').set(u.headers).set('Content-Type', 'application/json').send('{bad json')).status).toBe(400);
  });

  test('money is exact: amounts are rounded to paise and sums never drift', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    await addTx(api, u, { amount: 0.1, description: 'a' });
    await addTx(api, u, { amount: 0.2, description: 'b' });
    await addTx(api, u, { amount: 10.005, description: 'c' });
    const dash = await api.get('/api/dashboard').set(u.headers);
    expect(dash.body.current.expense).toBe(10.31);
    const big = await addTx(api, u, { amount: 1234.567, description: 'd' });
    expect(big.body.amount).toBe(1234.57);
  });

  test('auto-categorizes by keyword and learns from a manual correction', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    const food = await categoryId(api, u, 'Food'), health = await categoryId(api, u, 'Health');
    const a = await addTx(api, u, { amount: 300, description: 'Swiggy dinner' });
    expect(a.body.category.name).toBe('Food');
    const fix = await api.put(`/api/transactions/${a.body.id}`).set(u.headers).send({ type: 'expense', amount: 300, description: 'Swiggy dinner', date: today(), categoryId: health });
    expect(fix.status).toBe(200);
    const b = await addTx(api, u, { amount: 120, description: 'Swiggy snack' });
    expect(b.body.categoryId).toBe(health); // the user's own rule wins
    expect(food).not.toBe(health);
    expect((await api.get('/api/transactions/suggest?q=swiggy').set(u.headers)).body.source).toBe('your rule');
  });

  test('quick-add parse turns a sentence into a draft and saves nothing', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    const p = await api.post('/api/transactions/parse').set(u.headers).send({ text: 'Swiggy 450 yesterday' });
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ type: 'expense', amount: 450, description: 'Swiggy', categoryName: 'Food' });
    expect(p.body.date).toBe(new Date(Date.now() - 864e5).toISOString().slice(0, 10));
    expect((await api.post('/api/transactions/parse').set(u.headers).send({ text: 'hello there' })).status).toBe(400);
    expect((await api.get('/api/transactions').set(u.headers)).body.total).toBe(0);
  });

  test('receipt photo is read by the AI, validated, and only suggested', async () => {
    const ok = makeApp();
    const u = await signup(ok.api);
    const img = 'A'.repeat(400);
    const r = await ok.api.post('/api/transactions/receipt').set(u.headers).send({ image: img, mimeType: 'image/jpeg' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ amount: 345.5, description: 'Cafe Moka', date: '2026-10-10', type: 'expense' });
    expect((await ok.api.post('/api/transactions/receipt').set(u.headers).send({ image: img, mimeType: 'application/pdf' })).status).toBe(400);
    expect((await ok.api.get('/api/transactions').set(u.headers)).body.total).toBe(0);
    const junk = makeApp({ readReceipt: async () => ({ merchant: null, total: null }) });
    const u2 = await signup(junk.api);
    expect((await junk.api.post('/api/transactions/receipt').set(u2.headers).send({ image: img, mimeType: 'image/png' })).status).toBe(422);
    const down = makeApp({ readReceipt: async () => { throw new Error('boom'); } });
    const u3 = await signup(down.api);
    expect((await down.api.post('/api/transactions/receipt').set(u3.headers).send({ image: img, mimeType: 'image/png' })).status).toBe(502);
  });
});

describe('budgets, alerts and dashboard', () => {
  test('budget status, upsert, and one alert per threshold', async () => {
    const { api, mails } = makeApp();
    const u = await signup(api, 'b@example.com');
    const food = await categoryId(api, u, 'Food');
    expect((await api.put('/api/budgets').set(u.headers).send({ categoryId: food, amount: 1000 })).status).toBe(200);
    await api.put('/api/budgets').set(u.headers).send({ categoryId: food, amount: 1000 });
    expect((await api.get('/api/budgets').set(u.headers)).body).toHaveLength(1);
    await addTx(api, u, { amount: 850, description: 'Swiggy', categoryId: food });
    await new Promise((r) => setTimeout(r, 30));
    expect(mails.filter((m) => /budget is at/.test(m.subject))).toHaveLength(1);
    await addTx(api, u, { amount: 10, description: 'Swiggy 2', categoryId: food });
    await new Promise((r) => setTimeout(r, 30));
    expect(mails.filter((m) => /budget is at/.test(m.subject))).toHaveLength(1); // not repeated
    await addTx(api, u, { amount: 300, description: 'Swiggy 3', categoryId: food });
    await new Promise((r) => setTimeout(r, 30));
    expect(mails.filter((m) => /over your Food/.test(m.subject))).toHaveLength(1);
    const b = (await api.get('/api/budgets').set(u.headers)).body[0];
    expect(b).toMatchObject({ spent: 1160, pct: 116 });
  });

  test('"why did this change" is computed from real data and survives an AI failure', async () => {
    const { api, prisma } = makeApp({ aiText: 'Reworded.' });
    const u = await signup(api);
    const food = await categoryId(api, u, 'Food');
    const now = new Date();
    const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 12));
    await prisma.transaction.create({ data: { userId: u.id, categoryId: food, type: 'expense', amount: 100, description: 'old', date: prev } });
    await addTx(api, u, { amount: 700, description: 'Big dinner', categoryId: food });
    const e = await api.get('/api/explain').set(u.headers);
    expect(e.status).toBe(200);
    expect(e.body.overall.spent).toBe(700);
    expect(e.body.drivers[0].category).toBe('Food');
    expect(e.body.narrative).toBe('Reworded.');
    const down = makeApp();
    down.services.ai.generateText = async () => { throw new Error('ai down'); };
    const u2 = await signup(down.api);
    await addTx(down.api, u2, { amount: 50, description: 'x' });
    const e2 = await down.api.get('/api/explain').set(u2.headers);
    expect(e2.status).toBe(200);
    expect(e2.body.narrative).toBeNull();
  });

  test('calendar groups spending by day with heat levels', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    const month = today().slice(0, 7);
    await addTx(api, u, { amount: 100, description: 'a', date: `${month}-02` });
    await addTx(api, u, { amount: 400, description: 'b', date: `${month}-02` });
    await addTx(api, u, { amount: 50, description: 'c', date: `${month}-05` });
    await addTx(api, u, { type: 'income', amount: 9000, description: 'Salary', date: `${month}-01` });
    const c = await api.get(`/api/calendar?month=${month}`).set(u.headers);
    expect(c.body.total).toBe(550);
    expect(c.body.busiest).toBe(`${month}-02`);
    const d2 = c.body.days.find((d) => d.date === `${month}-02`);
    expect(d2).toMatchObject({ spent: 500, count: 2, level: 4 });
    expect(c.body.days.find((d) => d.date === `${month}-05`).level).toBe(2);
  });
});

describe('import / export / recurring / goals / analytics', () => {
  test('import skips duplicates (also inside the same file) and bad dates; export neutralises formulas', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    const rows = [
      { date: '2026-10-02', description: 'Zomato', amount: 250, type: 'expense' },
      { date: '2026-10-02', description: 'zomato ', amount: 250, type: 'expense' },
      { date: 'garbage', description: 'Bad row', amount: 5, type: 'expense' },
      { date: '2026-10-03', description: '=HYPERLINK("http://evil")', amount: 10, type: 'expense' },
    ];
    const a = await api.post('/api/import').set(u.headers).send({ rows });
    expect(a.body).toEqual({ imported: 2, duplicates: 1, invalid: 1 });
    const b = await api.post('/api/import').set(u.headers).send({ rows });
    expect(b.body.imported).toBe(0);
    expect((await api.post('/api/import').set(u.headers).send({ rows: [] })).status).toBe(400);
    const csv = (await api.get('/api/export?month=2026-10').set(u.headers)).text;
    expect(csv).toContain('"\'=HYPERLINK');
    expect(csv).not.toMatch(/,"=HYPERLINK/);
  });

  test('recurring rules, goals and analytics', async () => {
    const { api, jobs } = makeApp();
    const u = await signup(api);
    const bills = await categoryId(api, u, 'Bills');
    const past = new Date(Date.now() - 2 * 864e5).toISOString();
    const rec = await api.post('/api/recurring').set(u.headers).send({ type: 'expense', amount: 499, description: 'Gym', categoryId: bills, frequency: 'weekly', nextRun: past });
    expect(rec.status).toBe(200);
    expect(await jobs.runRecurring()).toBe(1);
    expect(await jobs.runRecurring()).toBe(0); // idempotent
    expect((await api.patch(`/api/recurring/${rec.body.id}/toggle`).set(u.headers)).body.active).toBe(false);
    const g = await api.post('/api/goals').set(u.headers).send({ name: 'Trip', target: 10000, deadline: new Date(Date.now() + 90 * 864e5).toISOString() });
    await api.post(`/api/goals/${g.body.id}/add`).set(u.headers).send({ amount: 2500.5 });
    const goals = (await api.get('/api/goals').set(u.headers)).body;
    expect(goals[0]).toMatchObject({ saved: 2500.5, pct: 25 });
    const an = await api.get('/api/analytics').set(u.headers);
    expect(an.body.months).toHaveLength(6);
  });
});

describe('assistant', () => {
  test('chat saves history, hands the model tools bound to the logged-in user, and degrades gracefully', async () => {
    let toolResult;
    const m = makeApp({ chatWithTools: async ({ declarations, runTool }) => { toolResult = await runTool('search_transactions', { query: 'swiggy', sort: 'amount', limit: 1 }); return `tools:${declarations.map((d) => d.name).join(',')}`; } });
    const a = await signup(m.api, 'a@example.com'), b = await signup(m.api, 'b@example.com');
    await addTx(m.api, a, { amount: 640, description: 'Swiggy big order' });
    await addTx(m.api, b, { amount: 9999, description: 'Swiggy SECRET' });
    const r = await m.api.post('/api/chat').set(a.headers).send({ message: 'biggest swiggy order?' });
    expect(r.body.reply).toContain('search_transactions');
    expect(r.body.reply).toContain('get_goals');
    expect(toolResult.count).toBe(1);
    expect(toolResult.transactions[0].amount).toBe(640);
    expect(JSON.stringify(toolResult)).not.toContain('SECRET');
    expect((await m.api.get('/api/chat').set(a.headers)).body).toHaveLength(2);
    expect((await m.api.get('/api/chat').set(b.headers)).body).toHaveLength(0);
    expect((await m.api.post('/api/chat').set(a.headers).send({ message: '' })).status).toBe(400);
    expect((await m.api.post('/api/chat').set(a.headers).send({ message: 'x'.repeat(501) })).status).toBe(400);

    const broken = makeApp({ chatWithTools: async () => { throw new Error('429 quota'); } });
    const u = await signup(broken.api);
    const d = await broken.api.post('/api/chat').set(u.headers).send({ message: 'am I overspending?' });
    expect(d.status).toBe(200);
    expect(d.body.degraded).toBe(true);
    expect(d.body.reply).toMatch(/quota/i);
  });
});
