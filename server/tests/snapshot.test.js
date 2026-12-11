import { analyse, fallbackAnswer } from '../src/lib/snapshot.js';
import { normalizePhone } from '../src/lib/phone.js';

const D = (s) => new Date(s + 'T12:00:00Z');
const tx = (date, amount, category = 'Food', type = 'expense') => ({ date: D(date), type, amount, category, description: `${category} spend` });
const budgets = [{ category: 'Food', budget: 12000 }, { category: 'Shopping', budget: 18000 }]; // total 30,000

describe('assistant judges spending by pace, on any day of the month', () => {
  test('day 6: heavy early spending is flagged as overspending', () => {
    const s = analyse({ txs: [tx('2026-10-02', 9000)], budgets }, D('2026-10-06'));
    expect(s.projected).toBe(46500);
    expect(s.verdict).toMatch(/overspending/);
  });
  test('day 16: moderate spending is on track', () => {
    const s = analyse({ txs: [tx('2026-10-10', 14000)], budgets }, D('2026-10-16'));
    expect(s.projected).toBe(27125);
    expect(s.verdict).toBe('on track');
  });
  test('day 27: slightly ahead of pace, then over budget', () => {
    expect(analyse({ txs: [tx('2026-10-20', 28000)], budgets }, D('2026-10-27')).verdict).toBe('slightly ahead of pace');
    expect(analyse({ txs: [tx('2026-10-20', 31000)], budgets }, D('2026-10-27')).verdict).toBe('over budget');
  });
  test('daily allowance counts the days that are left', () => {
    const s = analyse({ txs: [tx('2026-10-02', 9000)], budgets }, D('2026-10-06'));
    expect(s.daysLeft).toBe(26);
    expect(Math.round(s.allowance)).toBe(Math.round(21000 / 26));
  });
  test('without budgets it compares with last month by the SAME day', () => {
    const s = analyse({ txs: [tx('2026-09-02', 5000), tx('2026-09-20', 5000), tx('2026-10-02', 8000)] }, D('2026-10-06'));
    expect(s.prevToDate).toBe(5000);
    expect(s.prevTotal).toBe(10000);
    expect(s.verdict).toMatch(/more than last month/);
    expect(s.text).toContain('by the same day');
  });
  test('flags categories that are ahead of pace and warns about early-month data', () => {
    const s = analyse({ txs: [tx('2026-10-01', 6000)], budgets }, D('2026-10-02'));
    expect(s.early).toBe(true);
    expect(s.cats.find((c) => c.category === 'Food').flag).toBe('ahead of pace');
    expect(s.text).toContain('Very early');
  });
  test('offline answer still uses the real numbers', () => {
    const a = fallbackAnswer(analyse({ txs: [tx('2026-10-02', 9000)], budgets }, D('2026-10-06')));
    expect(a).toContain('overspending');
    expect(a).toContain('₹9,000');
  });
});

test('mobile numbers are normalised', () => {
  expect(normalizePhone('98765 43210')).toBe('+919876543210');
  expect(normalizePhone('+44 7700 900123')).toBe('+447700900123');
  expect(normalizePhone('12345')).toBeNull();
});
