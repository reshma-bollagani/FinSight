import { forecast, advance, dueRuns, rowHash, budgetLevel, goalPlan } from '../src/lib/finance.js';

const d = (s) => new Date(s + 'T00:00:00Z');
const iso = (x) => x.toISOString().slice(0, 10);

describe('forecast', () => {
  test('says not enough data in the first 3 days', () => {
    expect(forecast(500, 9999, d('2026-07-03')).enough).toBe(false);
  });
  test('projects month-end spend from the daily average', () => {
    const f = forecast(1000, 3000, d('2026-07-10')); // 100/day * 31 days
    expect(f.projected).toBe(3100);
    expect(f.overBy).toBe(100);
  });
  test('no overage when projection is under budget', () => {
    expect(forecast(1000, 9000, d('2026-07-10')).overBy).toBe(0);
  });
  test('overBy is null when no budget is set', () => {
    expect(forecast(1000, 0, d('2026-07-10')).overBy).toBeNull();
  });
  test('uses the real month length (February)', () => {
    expect(forecast(280, 0, d('2026-02-14')).projected).toBe(560);
  });
});

describe('recurring dates', () => {
  test('31st falls back to Feb 28, then returns to the 31st', () => {
    expect(iso(advance(d('2026-01-31'), 'monthly', 31))).toBe('2026-02-28');
    expect(iso(advance(d('2026-02-28'), 'monthly', 31))).toBe('2026-03-31');
  });
  test('leap year gives Feb 29', () => {
    expect(iso(advance(d('2028-01-31'), 'monthly', 31))).toBe('2028-02-29');
  });
  test('rolls over the year end', () => {
    expect(iso(advance(d('2026-12-15'), 'monthly', 15))).toBe('2027-01-15');
  });
  test('weekly adds 7 days', () => {
    expect(iso(advance(d('2026-03-01'), 'weekly', 1))).toBe('2026-03-08');
  });
  test('catches up every missed monthly run', () => {
    const { dates, next } = dueRuns(d('2026-01-31'), 'monthly', d('2026-04-01'), 31);
    expect(dates.map(iso)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(iso(next)).toBe('2026-04-30');
  });
  test('catches up weekly runs, including today', () => {
    expect(dueRuns(d('2026-03-01'), 'weekly', d('2026-03-15')).dates).toHaveLength(3);
  });
  test('does nothing for a future rule', () => {
    expect(dueRuns(d('2026-06-01'), 'monthly', d('2026-05-01')).dates).toHaveLength(0);
  });
});

describe('csv duplicate hash', () => {
  const row = { date: '2026-05-01', amount: 450, description: 'Swiggy  Dinner' };
  test('ignores case and extra spaces', () => {
    expect(rowHash(1, row)).toBe(rowHash(1, { ...row, description: ' swiggy dinner ' }));
  });
  test('differs when amount, date or user differs', () => {
    expect(rowHash(1, row)).not.toBe(rowHash(1, { ...row, amount: 451 }));
    expect(rowHash(1, row)).not.toBe(rowHash(1, { ...row, date: '2026-05-02' }));
    expect(rowHash(1, row)).not.toBe(rowHash(2, row));
  });
});

describe('budget alert level', () => {
  test.each([[50, 0], [79, 0], [80, 80], [99, 80], [100, 100], [150, 100]])('%i%% -> level %i', (pct, level) => {
    expect(budgetLevel(pct)).toBe(level);
  });
});

describe('savings goals', () => {
  const jan1 = d('2026-01-01').getTime();
  test('required monthly saving', () => {
    const g = goalPlan(12000, 0, d('2026-07-01'), jan1);
    expect(g.monthsLeft).toBe(6);
    expect(g.requiredMonthly).toBe(2000);
  });
  test('progress percentage', () => {
    expect(goalPlan(1000, 250, d('2026-07-01'), jan1).pct).toBe(25);
  });
  test('reached goal needs nothing more', () => {
    const g = goalPlan(5000, 5000, d('2026-07-01'), jan1);
    expect(g.remaining).toBe(0);
    expect(g.pct).toBe(100);
    expect(g.overdue).toBe(false);
  });
  test('past deadline with money left is overdue, min 1 month', () => {
    const g = goalPlan(1000, 200, d('2026-01-01'), d('2026-02-01').getTime());
    expect(g.overdue).toBe(true);
    expect(g.monthsLeft).toBe(1);
  });
});
