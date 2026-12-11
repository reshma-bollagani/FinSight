import { extractClaims, verifyText, collectNumbers } from '../src/lib/verifier.js';
import { detectAnomalies } from '../src/lib/anomaly.js';
import { detectRecurring } from '../src/lib/recurringDetect.js';
import { evaluateAffordability, cashflowForecast } from '../src/lib/planner.js';
import { monthlyReview } from '../src/lib/review.js';
import { normDesc } from '../src/lib/text.js';

const NOW = new Date('2026-10-14T10:00:00Z');
const d = (s) => new Date(`${s}T12:00:00Z`);
let id = 0;
const tx = (date, amount, description, category = 'Food', type = 'expense') => ({ id: ++id, date: d(date), amount, description, category, type, categoryId: 1 });

describe('claim verifier', () => {
  test('extracts money, percentages and large bare numbers, but not dates, durations or counts', () => {
    const c = extractClaims('On 14 Oct (day 14 of 31) you spent ₹12,400 which is 83% of budget, top 3 categories, 30 days left, in 2026, and 5,000 more.');
    expect(c.map((x) => [x.unit, x.value])).toEqual([['currency', 12400], ['percent', 83], ['number', 5000]]);
  });
  test('understands k, lakh and Indian digit grouping', () => {
    expect(extractClaims('₹1,23,456 and ₹2.5 lakh and 15k').map((x) => x.value)).toEqual([123456, 250000, 15000]);
  });
  test('passes figures that exist in the data, within rounding', () => {
    const r = verifyText('You spent ₹31,078 so far, up 15%.', { spent: 31077.5, pct: 15 });
    expect(r).toMatchObject({ ok: true, checked: 2, unsupported: [] });
  });
  test('catches an invented or altered number', () => {
    const r = verifyText('You spent ₹31,077 and saved ₹9,999 (40%).', { spent: 31077, pct: 15 });
    expect(r.ok).toBe(false);
    expect(r.unsupported).toEqual(['₹9,999', '40%']);
  });
  test('a sum the model worked out itself is NOT accepted (it must come from the data)', () => {
    expect(verifyText('Food and Rent together are ₹20,000.', { food: 2000, rent: 18000 }).ok).toBe(false);
  });
  test('text with no figures is trivially fine, and evidence can come from strings and nested data', () => {
    expect(verifyText('Looking good.', {}).ok).toBe(true);
    expect(collectNumbers('left ₹5,923 of ₹37,000', { a: [{ b: 12.5 }] }, new Date())).toEqual([5923, 37000, 12.5]);
  });
});

describe('anomaly detection', () => {
  const base = [tx('2026-08-05', 400), tx('2026-08-20', 450), tx('2026-09-10', 380), tx('2026-09-25', 420), tx('2026-10-01', 410)];
  test('flags a charge far above the category norm, with the reason', () => {
    const out = detectAnomalies([...base, tx('2026-10-12', 5200, 'Fancy dinner')], NOW);
    const big = out.find((a) => a.type === 'large');
    expect(big).toMatchObject({ amount: 5200, severity: 'danger' });
    expect(big.detail).toMatch(/times|x your usual/);
  });
  test('does not flag normal spending or categories with too little history', () => {
    expect(detectAnomalies(base, NOW)).toEqual([]);
    expect(detectAnomalies([tx('2026-10-01', 400), tx('2026-10-12', 9000)], NOW)).toEqual([]);
  });
  test('flags the same merchant and amount twice within 72 hours', () => {
    const out = detectAnomalies([tx('2026-10-10', 640, 'Dominos #4821'), tx('2026-10-11', 640, 'DOMINOS #5530')], NOW);
    expect(out.map((a) => a.type)).toContain('duplicate');
    expect(detectAnomalies([tx('2026-10-01', 640, 'Dominos'), tx('2026-10-11', 640, 'Dominos')], NOW).some((a) => a.type === 'duplicate')).toBe(false);
  });
  test('flags a big first-time merchant only when there is enough history', () => {
    const hist = [...base, tx('2026-09-02', 300, 'Chai'), tx('2026-09-03', 350, 'Lunch'), tx('2026-09-04', 330, 'Snacks'), tx('2026-09-05', 310, 'Bread'), tx('2026-09-06', 320, 'Milk')];
    expect(detectAnomalies([...hist, tx('2026-10-13', 4500, 'Mystery Store', 'Shopping')], NOW).map((a) => a.type)).toContain('new_merchant');
  });
  test('flags a category running at double its usual month', () => {
    const t = [tx('2026-08-10', 2000, 'x'), tx('2026-09-10', 2200, 'y'), tx('2026-10-05', 3000, 'z'), tx('2026-10-08', 3500, 'w')];
    expect(detectAnomalies(t, NOW).find((a) => a.type === 'spike')).toMatchObject({ key: 'spike:2026-10:Food', category: 'Food' });
  });
  test('ignores income and old history', () => {
    expect(detectAnomalies([tx('2026-10-01', 90000, 'Salary', 'Other', 'income')], NOW)).toEqual([]);
  });
});

describe('recurring detection', () => {
  const monthly = ['2026-07-06', '2026-08-06', '2026-09-06', '2026-10-06'].map((x) => tx(x, 799, 'Airtel broadband', 'Bills'));
  test('finds a monthly bill and predicts the next date', () => {
    const [r] = detectRecurring(monthly, [], NOW);
    expect(r).toMatchObject({ description: 'Airtel broadband', frequency: 'monthly', amount: 799, nextRun: '2026-11-06', occurrences: 4 });
    expect(r.confidence).toBeGreaterThan(0.8);
  });
  test('finds weekly payments and groups changing order numbers together', () => {
    const w = ['2026-09-16', '2026-09-23', '2026-09-30', '2026-10-07', '2026-10-14'].map((x, i) => tx(x, 499, `Gym pass #${100 + i}`, 'Health'));
    expect(detectRecurring(w, [], NOW)[0]).toMatchObject({ frequency: 'weekly', occurrences: 5 });
  });
  test('ignores what is already tracked, irregular gaps, varying amounts and too few occurrences', () => {
    expect(detectRecurring(monthly, ['airtel broadband'], NOW)).toEqual([]);
    expect(detectRecurring(['2026-06-01', '2026-07-20', '2026-08-02', '2026-10-01'].map((x) => tx(x, 500, 'Random')), [], NOW)).toEqual([]);
    expect(detectRecurring(['2026-08-06', '2026-09-06', '2026-10-06'].map((x, i) => tx(x, [300, 900, 100][i], 'Swiggy')), [], NOW)).toEqual([]);
    expect(detectRecurring(monthly.slice(0, 2), [], NOW)).toEqual([]);
  });
  test('drops payments that stopped a long time ago', () => {
    expect(detectRecurring(['2026-03-06', '2026-04-06', '2026-05-06'].map((x) => tx(x, 199, 'Old app')), [], NOW)).toEqual([]);
  });
  test('detects recurring income too', () => {
    expect(detectRecurring(['2026-08-01', '2026-09-01', '2026-10-01'].map((x) => tx(x, 65000, 'Salary', 'Other', 'income')), [], NOW)[0].type).toBe('income');
  });
  test('normDesc', () => expect(normDesc('Swiggy Order #4821')).toBe('swiggy order'));
});

describe('affordability', () => {
  test.each([
    [{ amount: 10000, balance: 60000, obligations: 5000, buffer: 10000, goals: [{ name: 'Trip', monthly: 5000 }] }, 'safe', 40000],
    [{ amount: 42000, balance: 60000, obligations: 5000, buffer: 10000, goals: [{ name: 'Trip', monthly: 5000 }] }, 'tight', 8000],
    [{ amount: 60000, balance: 60000, obligations: 5000, buffer: 10000, goals: [] }, 'not_affordable', -5000],
  ])('verdicts: %#', (input, verdict, after) => {
    const r = evaluateAffordability(input);
    expect(r.verdict).toBe(verdict);
    expect(r.after).toBe(after);
  });
  test('says how long it takes to rebuild the buffer, and flags an estimated balance', () => {
    const r = evaluateAffordability({ amount: 50000, balance: 60000, balanceEstimated: true, obligations: 5000, buffer: 10000, goals: [], monthlyNet: 8000 });
    expect(r.verdict).toBe('tight');
    expect(r.shortfall).toBe(r.buffer - r.after);
    expect(r.monthsToRecover).toBe(Math.ceil(r.shortfall / 8000));
    expect(r.assumptions.join(' ')).toMatch(/estimated/);
  });
  test('exact paise arithmetic', () => {
    expect(evaluateAffordability({ amount: 0.2, balance: 0.3, obligations: 0, buffer: 0 }).after).toBe(0.1);
  });
});

describe('cash-flow forecast', () => {
  const history = [];
  for (let i = 1; i <= 60; i++) history.push(tx(new Date(NOW.getTime() - i * 864e5).toISOString().slice(0, 10), 500 + ((i * 37) % 11) * 60, `Spend ${i}`));
  test('projects balance down by typical daily spending and builds a widening band', () => {
    const f = cashflowForecast({ balance: 50000, rules: [], txs: history, now: NOW });
    const [h30, h60, h90] = f.horizons;
    expect(f.dailyVariableSpend).toBeGreaterThan(500);
    expect(h30.balance).toBeLessThan(50000);
    expect(h60.balance).toBeLessThan(h30.balance);
    expect(h90.high - h90.low).toBeGreaterThan(h30.high - h30.low);
    expect(f.series).toHaveLength(13);
  });
  test('recurring bills and income are scheduled on their dates, and rule-matching history is not double counted', () => {
    const rules = [{ description: 'Rent', amount: 18000, type: 'expense', frequency: 'monthly', nextRun: new Date('2026-11-03T00:00:00Z'), dayOfMonth: 3, active: true }, { description: 'Salary', amount: 65000, type: 'income', frequency: 'monthly', nextRun: new Date('2026-11-01T00:00:00Z'), dayOfMonth: 1, active: true }];
    const f = cashflowForecast({ balance: 10000, rules, txs: [tx('2026-10-03', 18000, 'Rent', 'Rent'), tx('2026-10-01', 65000, 'Salary', 'Other', 'income')], now: NOW });
    expect(f.dailyVariableSpend).toBe(0);
    const h30 = f.horizons[0];
    expect(h30.scheduledOut).toBe(18000);
    expect(h30.scheduledIn).toBe(65000);
    expect(f.upcoming.map((u) => u.description)).toEqual(['Salary', 'Rent']);
  });
  test('reports the day the balance would run out', () => {
    const f = cashflowForecast({ balance: 2000, rules: [], txs: history, now: NOW });
    expect(f.runwayDays).toBeGreaterThan(0);
    expect(f.runwayDays).toBeLessThan(10);
    expect(cashflowForecast({ balance: 1e9, rules: [], txs: history, now: NOW }).runwayDays).toBeNull();
  });
  test('says so when there is little history', () => {
    expect(cashflowForecast({ balance: 1000, rules: [], txs: [tx('2026-10-12', 100, 'x')], now: NOW }).lowData).toBe(true);
  });
});

describe('monthly review', () => {
  const txs = [tx('2026-09-01', 60000, 'Salary', 'Other', 'income'), tx('2026-09-03', 18000, 'Rent', 'Rent'), tx('2026-09-10', 3000, 'Dinner', 'Food'), tx('2026-09-15', 2000, 'Shirt', 'Shopping'),
    tx('2026-08-03', 18000, 'Rent', 'Rent'), tx('2026-08-10', 2000, 'Dinner', 'Food'), tx('2026-08-15', 1000, 'Shirt', 'Shopping')];
  test('computes totals, savings, shifts and budget results', () => {
    const r = monthlyReview({ txs, ym: '2026-09', budgets: [{ category: 'Food', budget: 2500 }] });
    expect(r).toMatchObject({ income: 60000, spending: 23000, net: 37000, savingsRate: 62, previous: { spending: 21000 } });
    expect(r.shifts[0]).toMatchObject({ category: 'Food', delta: 1000, pct: 50 });
    expect(r.budgetResults[0]).toMatchObject({ category: 'Food', over: true });
    expect(r.notes.join(' ')).toMatch(/Food went over budget/);
  });
  test('never suggests trimming an essential category', () => {
    const t = [...txs, tx('2026-09-20', 5000, 'Medicine', 'Health'), tx('2026-08-20', 500, 'Medicine', 'Health')];
    const r = monthlyReview({ txs: t, ym: '2026-09', essentials: ['Health'] });
    expect(r.shifts[0].category).toBe('Health');
    expect(r.trimCandidate.category).toBe('Food');
    const onlyEssential = monthlyReview({ txs: [tx('2026-08-20', 500, 'Medicine', 'Health'), tx('2026-09-20', 5000, 'Medicine', 'Health')], ym: '2026-09', essentials: ['Health'] });
    expect(onlyEssential.trimCandidate).toBeNull();
    expect(onlyEssential.notes.join(' ')).toMatch(/essentials/);
  });
  test('handles an empty month', () => {
    const r = monthlyReview({ txs: [], ym: '2026-09' });
    expect(r.notes).toEqual(['There are no transactions in this month.']);
    expect(r.savingsRate).toBeNull();
  });
});
