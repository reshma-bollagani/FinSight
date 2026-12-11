import { makeApp, signup, auth, categoryId } from './helpers/app.js';

const today = () => new Date().toISOString().slice(0, 10);

describe('one user can never touch another user\'s data', () => {
  async function setup() {
    const m = makeApp();
    const a = await signup(m.api, 'alice@example.com', 'Alice'), b = await signup(m.api, 'bob@example.com', 'Bob');
    const aFood = await categoryId(m.api, a, 'Food');
    const tx = (await m.api.post('/api/transactions').set(a.headers).send({ type: 'expense', amount: 500, description: 'Alice private', date: today(), categoryId: aFood })).body;
    const goal = (await m.api.post('/api/goals').set(a.headers).send({ name: 'Alice goal', target: 5000, deadline: new Date(Date.now() + 864e7).toISOString() })).body;
    const rec = (await m.api.post('/api/recurring').set(a.headers).send({ type: 'expense', amount: 99, description: 'Alice sub', categoryId: aFood, frequency: 'monthly', nextRun: new Date(Date.now() + 864e5).toISOString() })).body;
    await m.api.put('/api/budgets').set(a.headers).send({ categoryId: aFood, amount: 1000 });
    return { ...m, a, b, aFood, tx, goal, rec };
  }

  test('reads return only your own rows', async () => {
    const { api, b } = await setup();
    expect((await api.get('/api/transactions').set(b.headers)).body.total).toBe(0);
    expect((await api.get('/api/budgets').set(b.headers)).body).toEqual([]);
    expect((await api.get('/api/goals').set(b.headers)).body).toEqual([]);
    expect((await api.get('/api/recurring').set(b.headers)).body).toEqual([]);
    expect((await api.get('/api/dashboard').set(b.headers)).body.current.expense).toBe(0);
    expect((await api.get('/api/export?month=' + today().slice(0, 7)).set(b.headers)).text).not.toContain('Alice');
    const cats = (await api.get('/api/categories').set(b.headers)).body;
    expect(cats.every((c) => c.userId === b.id)).toBe(true);
  });

  test('writes against someone else\'s ids fail or do nothing', async () => {
    const { api, a, b, aFood, tx, goal, rec, prisma } = await setup();
    const body = { type: 'expense', amount: 1, description: 'hacked', date: today() };
    expect((await api.put(`/api/transactions/${tx.id}`).set(b.headers).send(body)).status).toBe(404);
    await api.delete(`/api/transactions/${tx.id}`).set(b.headers);
    expect(await prisma.transaction.count({ where: { id: tx.id } })).toBe(1);
    expect((await api.post(`/api/goals/${goal.id}/add`).set(b.headers).send({ amount: 100 })).status).toBe(404);
    await api.delete(`/api/goals/${goal.id}`).set(b.headers);
    expect(await prisma.goal.count({ where: { id: goal.id } })).toBe(1);
    expect((await api.patch(`/api/recurring/${rec.id}/toggle`).set(b.headers)).status).toBe(404);
    await api.delete(`/api/recurring/${rec.id}`).set(b.headers);
    expect(await prisma.recurringRule.count({ where: { id: rec.id } })).toBe(1);
    // using Alice's category id for Bob's own data is rejected
    expect((await api.post('/api/transactions').set(b.headers).send({ ...body, categoryId: aFood })).status).toBe(400);
    expect((await api.put('/api/budgets').set(b.headers).send({ categoryId: aFood, amount: 5 })).status).toBe(400);
    expect((await api.post('/api/recurring').set(b.headers).send({ type: 'expense', amount: 5, description: 'x', categoryId: aFood, frequency: 'weekly', nextRun: new Date().toISOString() })).status).toBe(400);
    // Alice is untouched
    expect((await api.get('/api/transactions').set(a.headers)).body.items[0].description).toBe('Alice private');
  });

  test('the AI assistant and tokens cannot cross accounts', async () => {
    const m = await setup();
    let seen;
    m.services.ai.chatWithTools = async ({ runTool }) => { seen = await runTool('search_transactions', { query: 'alice' }); return 'ok'; };
    await m.api.post('/api/chat').set(m.b.headers).send({ message: 'show alice private' });
    expect(seen.count).toBe(0);
    const forged = await m.api.get('/api/transactions').set(auth('eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0.bad'));
    expect(forged.status).toBe(401);
  });
});
