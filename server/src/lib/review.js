// Month-in-review facts. Pure maths; the AI only turns these into a readable paragraph.
import { round2 } from './decimal.js';

const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const ymOf = (d) => d.toISOString().slice(0, 7);
const pctChange = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null);

// txs: [{ date, type, amount, description, category }]; essentials: names of protected categories.
export function monthlyReview({ txs, budgets = [], ym, essentials = [] }) {
  const [y, m] = ym.split('-').map(Number), prevKey = ymOf(new Date(Date.UTC(y, m - 2, 1)));
  const tally = (key) => {
    const r = { income: 0, expense: 0, cat: {} };
    for (const t of txs.filter((t) => ymOf(t.date) === key)) { if (t.type === 'income') r.income += t.amount; else { r.expense += t.amount; r.cat[t.category] = (r.cat[t.category] || 0) + t.amount; } }
    return r;
  };
  const cur = tally(ym), prev = tally(prevKey), ess = new Set(essentials);
  const net = round2(cur.income - cur.expense), prevNet = round2(prev.income - prev.expense);
  const shifts = [...new Set([...Object.keys(cur.cat), ...Object.keys(prev.cat)])]
    .map((c) => ({ category: c, current: round2(cur.cat[c] || 0), previous: round2(prev.cat[c] || 0), delta: round2((cur.cat[c] || 0) - (prev.cat[c] || 0)), pct: pctChange(cur.cat[c] || 0, prev.cat[c] || 0), essential: ess.has(c) }))
    .filter((s) => s.delta !== 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const budgetResults = budgets.map((b) => ({ category: b.category, budget: b.budget, spent: round2(cur.cat[b.category] || 0), over: (cur.cat[b.category] || 0) > b.budget }));
  const top = txs.filter((t) => t.type === 'expense' && ymOf(t.date) === ym).sort((a, b) => b.amount - a.amount).slice(0, 3).map((t) => ({ description: t.description, amount: t.amount, category: t.category }));
  const cuttable = shifts.filter((s) => s.delta > 0 && !s.essential)[0] || null; // never suggest trimming an essential
  const notes = [];
  if (cur.expense === 0 && cur.income === 0) notes.push('There are no transactions in this month.');
  else {
    if (prev.expense > 0) notes.push(`Spending was ${inr(cur.expense)}, ${cur.expense >= prev.expense ? 'up' : 'down'} ${inr(Math.abs(cur.expense - prev.expense))} (${Math.abs(pctChange(cur.expense, prev.expense))}%) from ${inr(prev.expense)} the month before.`);
    else notes.push(`Spending was ${inr(cur.expense)}. There is no earlier month to compare with.`);
    if (cur.income > 0) notes.push(`You saved ${inr(net)}, which is ${Math.round((net / cur.income) * 100)}% of your income.`);
    budgetResults.filter((b) => b.over).forEach((b) => notes.push(`${b.category} went over budget: ${inr(b.spent)} against ${inr(b.budget)}.`));
    if (cuttable) notes.push(`${cuttable.category} rose by ${inr(cuttable.delta)}. It is the easiest place to trim next month.`);
    else if (shifts.some((s) => s.delta > 0)) notes.push('The categories that rose are essentials, so there is nothing to cut. Consider raising their budgets instead.');
  }
  return {
    month: ym, previousMonth: prevKey, income: round2(cur.income), spending: round2(cur.expense), net, savingsRate: cur.income ? Math.round((net / cur.income) * 100) : null,
    previous: { income: round2(prev.income), spending: round2(prev.expense), net: prevNet }, shifts: shifts.slice(0, 6), budgetResults, topExpenses: top,
    trimCandidate: cuttable && { category: cuttable.category, increase: cuttable.delta }, notes,
  };
}
