import { jest } from '@jest/globals';
import { parseQuickAdd } from '../src/lib/quickAdd.js';
import { weeklyDueAt, monthRange } from '../src/lib/finance.js';
import { decimalsToNumbers, round2 } from '../src/lib/decimal.js';
import { analyse, explainChange } from '../src/lib/snapshot.js';
import { emailProblem } from '../src/services/emailCheck.js';
import { checkEnv, otpEchoAllowed } from '../src/config.js';

const T = new Date('2026-10-14T10:00:00Z'); // Wednesday

describe('parseQuickAdd', () => {
  const p = (s) => parseQuickAdd(s, T);
  test.each([
    ['chai 40', { type: 'expense', amount: 40, description: 'Chai', date: '2026-10-14' }],
    ['Swiggy 450 yesterday', { amount: 450, description: 'Swiggy', date: '2026-10-13' }],
    ['rent 15k on 5th', { amount: 15000, description: 'Rent', date: '2026-10-05' }],
    ['salary 65000', { type: 'income', amount: 65000 }],
    ['+500 cashback', { type: 'income', amount: 500 }],
    ['cab 120 3 days ago', { amount: 120, date: '2026-10-11' }],
    ['petrol 1,200 last friday', { amount: 1200, date: '2026-10-09' }],
    ['coffee rs 80 5 oct', { amount: 80, date: '2026-10-05' }],
    ['dinner 300 2026-10-01', { date: '2026-10-01' }],
    ['spent ₹2.5 lakh on car', { amount: 250000 }],
  ])('%s', (text, expected) => expect(p(text)).toMatchObject(expected));
  test('rejects input without an amount or text', () => {
    expect(p('hello').error).toBeTruthy();
    expect(p('   ').error).toBeTruthy();
    expect(p('x 0').error).toBeTruthy();
  });
});

describe('dates and decimals', () => {
  test('weeklyDueAt is the most recent Monday 03:00 UTC', () => {
    expect(weeklyDueAt(new Date('2026-10-14T10:00:00Z')).toISOString()).toBe('2026-10-12T03:00:00.000Z');
    expect(weeklyDueAt(new Date('2026-10-12T02:00:00Z')).toISOString()).toBe('2026-10-05T03:00:00.000Z'); // Monday before 3am
    expect(weeklyDueAt(new Date('2026-10-12T03:00:00Z')).toISOString()).toBe('2026-10-12T03:00:00.000Z');
    expect(weeklyDueAt(new Date('2026-10-18T23:00:00Z')).toISOString()).toBe('2026-10-12T03:00:00.000Z'); // Sunday
  });
  test('monthRange', () => {
    expect(monthRange('2026-02').lt.toISOString()).toBe('2026-03-01T00:00:00.000Z');
    expect(monthRange(undefined, T).gte.toISOString()).toBe('2026-10-01T00:00:00.000Z');
  });
  test('Decimal objects become numbers, everything else is untouched', () => {
    class Decimal { constructor(v) { this.v = v; } toNumber() { return this.v; } }
    const d = new Date();
    const out = decimalsToNumbers({ a: new Decimal(1.25), list: [new Decimal(2), { b: new Decimal(3.5) }], when: d, s: 'x', n: null });
    expect(out).toEqual({ a: 1.25, list: [2, { b: 3.5 }], when: d, s: 'x', n: null });
  });
  test('round2 removes float noise', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(10.005)).toBe(10.01);
  });
});

describe('explainChange', () => {
  const tx = (d, amount, category, type = 'expense') => ({ date: new Date(`${d}T12:00:00Z`), type, amount, description: category + ' stuff', category });
  test('compares with the same day last month and names the biggest driver', () => {
    const s = analyse({ txs: [tx('2026-09-05', 500, 'Food'), tx('2026-09-20', 5000, 'Rent'), tx('2026-10-05', 1500, 'Food'), tx('2026-10-08', 200, 'Transport')], budgets: [{ category: 'Food', budget: 1200 }] }, T);
    const e = explainChange(s);
    expect(e.overall).toMatchObject({ spent: 1700, prevToDate: 500, delta: 1200 });
    expect(e.drivers[0]).toMatchObject({ category: 'Food', delta: 1000 });
    expect(e.headline).toMatch(/more than the same point last month/);
    expect(e.notes.join(' ')).toMatch(/Over budget: Food/);
  });
  test('says so when there is no history', () => {
    const e = explainChange(analyse({ txs: [tx('2026-10-05', 100, 'Food')] }, T));
    expect(e.drivers).toEqual([]);
    expect(e.headline).toMatch(/no earlier month/i);
  });
});

describe('emailProblem', () => {
  const ok = async () => [{ exchange: 'mx' }];
  const missing = async () => { throw Object.assign(new Error('x'), { code: 'ENOTFOUND' }); };
  const outage = async () => { throw Object.assign(new Error('x'), { code: 'ETIMEOUT' }); };
  test('blocks disposable domains', async () => expect(await emailProblem('a@mailinator.com', { resolveMx: ok })).toMatch(/Disposable/));
  test('accepts a domain with MX records', async () => expect(await emailProblem('a@example.com', { resolveMx: ok })).toBeNull());
  test('falls back to an A record when there is no MX', async () => expect(await emailProblem('a@example.com', { resolveMx: missing, resolve4: async () => ['1.1.1.1'] })).toBeNull());
  test('rejects domains that do not exist', async () => expect(await emailProblem('a@nope.invalid', { resolveMx: missing, resolve4: missing })).toMatch(/cannot receive/));
  test('a DNS outage never blocks a signup', async () => expect(await emailProblem('a@example.com', { resolveMx: outage, resolve4: outage })).toBeNull());
});

describe('config', () => {
  test('production refuses weak secrets and a missing CLIENT_URL', () => {
    const r = checkEnv({ NODE_ENV: 'production', JWT_SECRET: 'short', JWT_REFRESH_SECRET: 'x'.repeat(40) });
    expect(r.errors.join(' ')).toMatch(/JWT_SECRET/);
    expect(r.errors.join(' ')).toMatch(/CLIENT_URL/);
    expect(checkEnv({ NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40), CLIENT_URL: 'https://x.app', GEMINI_API_KEY: 'k', CRON_SECRET: 'c' }).errors).toEqual([]);
  });
  test('the on-screen OTP can never be enabled in production', () => {
    const old = { ...process.env };
    process.env.OTP_DEV_ECHO = 'true'; process.env.NODE_ENV = 'production';
    expect(otpEchoAllowed()).toBe(false);
    process.env.NODE_ENV = 'development';
    expect(otpEchoAllowed()).toBe(true);
    Object.assign(process.env, old);
  });
});
