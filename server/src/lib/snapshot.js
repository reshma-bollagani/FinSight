// Builds a fresh, pace-aware picture of the user's money. Pure maths in analyse(); the prompt text is derived from it.
import { goalPlan } from './finance.js';
import { round2 } from './decimal.js';

const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const ymOf = (d) => d.toISOString().slice(0, 7);
const sum = (a) => a.reduce((s, x) => s + x, 0);
const empty = () => ({ income: 0, expense: 0, cat: {} });

export function analyse({ txs, budgets = [], goals = [], recurring = [], essentials = [] }, now = new Date()) {
  const Y = now.getUTCFullYear(), M = now.getUTCMonth(), day = now.getUTCDate();
  const days = new Date(Date.UTC(Y, M + 1, 0)).getUTCDate(), daysLeft = days - day + 1;
  const curKey = ymOf(now), prevKey = ymOf(new Date(Date.UTC(Y, M - 1, 1)));
  const months = {}, prevToDate = { total: 0, cat: {} };
  for (const t of txs) {
    const k = ymOf(t.date), m = (months[k] ??= empty());
    if (t.type === 'income') { m.income += t.amount; continue; }
    m.expense += t.amount; m.cat[t.category] = (m.cat[t.category] || 0) + t.amount;
    if (k === prevKey && t.date.getUTCDate() <= day) { prevToDate.total += t.amount; prevToDate.cat[t.category] = (prevToDate.cat[t.category] || 0) + t.amount; }
  }
  const cur = months[curKey] || empty(), prev = months[prevKey] || empty();
  const spent = cur.expense, income = cur.income;
  const budgetTotal = sum(budgets.map((b) => b.budget));
  const projected = Math.round((spent / day) * days);
  const allowance = budgetTotal ? Math.max(0, (budgetTotal - spent) / daysLeft) : null;

  let verdict;
  if (!spent) verdict = 'no spending recorded this month yet';
  else if (budgetTotal) {
    if (spent > budgetTotal) verdict = 'over budget';
    else if (projected > budgetTotal * 1.1) verdict = 'overspending: on pace to exceed the budget';
    else if (projected > budgetTotal) verdict = 'slightly ahead of pace';
    else verdict = 'on track';
  } else if (prevToDate.total > 0) {
    const r = spent / prevToDate.total;
    verdict = r > 1.2 ? 'spending more than last month at this point' : r < 0.8 ? 'spending less than last month at this point' : 'similar to last month at this point';
  } else verdict = 'no budget or earlier history to compare against';
  if (income > 0 && spent > income) verdict += '; spending is above this month\'s income';

  const cats = [...new Set([...Object.keys(cur.cat), ...budgets.map((b) => b.category)])].map((c) => {
    const b = budgets.find((x) => x.category === c)?.budget ?? null, s = cur.cat[c] || 0;
    return { category: c, spent: s, budget: b, pct: b ? Math.round((s / b) * 100) : null, lastMonthToDate: prevToDate.cat[c] || 0, lastMonthTotal: prev.cat[c] || 0, flag: b ? (s > b ? 'OVER BUDGET' : s > b * (day / days) * 1.15 ? 'ahead of pace' : 'ok') : null };
  }).sort((a, b) => b.spent - a.spent);

  const sorted = [...txs].sort((a, b) => b.date - a.date);
  const snap = {
    now, day, days, daysLeft, spent, income, budgetTotal, projected, allowance, verdict, early: day < 4,
    prevToDate: prevToDate.total, prevTotal: prev.expense, cats,
    last6: Object.keys(months).sort().map((k) => ({ month: k, income: months[k].income, expense: months[k].expense })),
    top: sorted.filter((t) => t.type === 'expense' && ymOf(t.date) === curKey).sort((a, b) => b.amount - a.amount).slice(0, 5),
    recent: sorted.slice(0, 8),
    goals: goals.map((g) => ({ name: g.name, target: g.target, saved: g.saved, ...goalPlan(g.target, g.saved, g.deadline, now.getTime()) })),
    recurring, essentials,
  };
  snap.text = toText(snap);
  return snap;
}

function toText(s) {
  const L = [];
  L.push(`TODAY: ${s.now.toISOString().slice(0, 10)}, day ${s.day} of ${s.days} (${s.daysLeft} days left including today)${s.early ? '. Very early in the month, so there is little data yet' : ''}`);
  L.push(`THIS MONTH: spent ${inr(s.spent)}, income ${inr(s.income)}, daily average ${inr(s.spent / s.day)}, projected month-end spend ${inr(s.projected)}`);
  L.push(`LAST MONTH: total ${inr(s.prevTotal)}; by the same day (day ${s.day}) it was ${inr(s.prevToDate)}`);
  L.push(s.budgetTotal ? `BUDGET: total ${inr(s.budgetTotal)}, left ${inr(s.budgetTotal - s.spent)}, allowance ${inr(s.allowance)} per day for the rest of the month` : 'BUDGET: none set');
  L.push(`VERDICT (computed from the numbers above): ${s.verdict}`);
  L.push('CATEGORIES (this month | budget | last month by same day | last month total):');
  s.cats.forEach((c) => L.push(`- ${c.category}: ${inr(c.spent)} | ${c.budget ? `${inr(c.budget)} (${c.pct}% used, ${c.flag})` : 'no budget'} | ${inr(c.lastMonthToDate)} | ${inr(c.lastMonthTotal)}`));
  L.push('MONTHLY TOTALS: ' + (s.last6.map((m) => `${m.month} income ${inr(m.income)} expenses ${inr(m.expense)}`).join('; ') || 'none'));
  L.push('BIGGEST EXPENSES THIS MONTH: ' + (s.top.map((t) => `${t.description} ${inr(t.amount)}`).join('; ') || 'none'));
  L.push('RECENT TRANSACTIONS: ' + (s.recent.map((t) => `${t.date.toISOString().slice(0, 10)} ${t.description} ${t.type === 'income' ? '+' : '-'}${inr(t.amount)}`).join('; ') || 'none'));
  if (s.goals.length) L.push('GOALS: ' + s.goals.map((g) => `${g.name} ${inr(g.saved)} of ${inr(g.target)}, needs ${inr(g.requiredMonthly)} a month`).join('; '));
  if (s.essentials.length) L.push(`ESSENTIAL CATEGORIES (the user protects these, so never suggest cutting them; suggest raising the budget instead): ${s.essentials.join(', ')}`);
  if (s.recurring.length) L.push('RECURRING: ' + s.recurring.map((r) => `${r.description} ${inr(r.amount)} ${r.frequency}`).join('; '));
  return L.join('\n');
}

// Used when Gemini is unreachable, so the assistant still answers from the user's data.
export function fallbackAnswer(s) {
  const L = [`Here is what your data shows (the AI service is unavailable right now).`, `Verdict: ${s.verdict}.`,
    `You have spent ${inr(s.spent)} in ${s.day} days (about ${inr(s.spent / s.day)} a day), which projects to ${inr(s.projected)} by month-end.`];
  if (s.budgetTotal) L.push(`Your budget is ${inr(s.budgetTotal)}; ${inr(Math.max(0, s.budgetTotal - s.spent))} is left, about ${inr(s.allowance)} a day for the next ${s.daysLeft} days.`);
  else L.push(`Last month by day ${s.day} you had spent ${inr(s.prevToDate)}.`);
  const hot = s.cats.filter((c) => c.flag && c.flag !== 'ok');
  if (hot.length) L.push('Watch: ' + hot.map((c) => `${c.category} (${c.pct}% of budget)`).join(', ') + '.');
  if (s.cats[0]?.spent) L.push(`Your biggest category is ${s.cats[0].category} at ${inr(s.cats[0].spent)}.`);
  return L.join('\n');
}

export async function buildSnapshot(prisma, userId, now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
  const [txs, budgets, goals, recurring, essentials] = await Promise.all([
    prisma.transaction.findMany({ where: { userId, date: { gte: start } }, include: { category: true } }),
    prisma.budget.findMany({ where: { userId }, include: { category: true } }),
    prisma.goal.findMany({ where: { userId } }),
    prisma.recurringRule.findMany({ where: { userId, active: true } }),
    prisma.category.findMany({ where: { userId, essential: true } }),
  ]);
  return analyse({
    txs: txs.map((t) => ({ date: t.date, type: t.type, amount: t.amount, description: t.description, category: t.category.name })),
    budgets: budgets.map((b) => ({ category: b.category.name, budget: b.amount })), goals, recurring, essentials: essentials.map((c) => c.name),
  }, now);
}

// Deterministic "why did this change?" answer. Every figure is computed here; the AI may only reword it.
export function explainChange(s) {
  const known = s.prevToDate > 0 || s.prevTotal > 0;
  const delta = round2(s.spent - s.prevToDate);
  const drivers = s.cats
    .map((c) => ({ category: c.category, thisMonth: c.spent, lastMonthToDate: c.lastMonthToDate, delta: round2(c.spent - c.lastMonthToDate), pct: c.lastMonthToDate > 0 ? Math.round((c.spent / c.lastMonthToDate - 1) * 100) : null }))
    .filter((d) => d.thisMonth > 0 || d.lastMonthToDate > 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 4);
  const notes = [];
  if (!known) return { headline: 'There is no earlier month to compare with yet. Keep logging and this will fill in.', drivers: [], notes, overall: { spent: s.spent, prevToDate: 0, delta: s.spent, pct: null } };
  const pct = s.prevToDate > 0 ? Math.round((s.spent / s.prevToDate - 1) * 100) : null;
  const headline = delta === 0 ? `You have spent ${inr(s.spent)} so far, the same as this point last month.`
    : `You have spent ${inr(s.spent)} so far, ${inr(Math.abs(delta))} ${delta > 0 ? 'more' : 'less'} than the same point last month${pct !== null ? ` (${pct > 0 ? '+' : ''}${pct}%)` : ''}.`;
  for (const d of drivers.slice(0, 2)) if (d.delta !== 0) notes.push(`${d.category} is ${d.delta > 0 ? 'up' : 'down'} ${inr(Math.abs(d.delta))}${d.pct !== null ? ` (${d.pct > 0 ? '+' : ''}${d.pct}%)` : ''} against day ${s.day} of last month.`);
  if (s.top[0]) notes.push(`Your biggest expense this month is ${s.top[0].description} at ${inr(s.top[0].amount)}.`);
  const over = s.cats.filter((c) => c.flag === 'OVER BUDGET');
  if (over.length) notes.push(`Over budget: ${over.map((c) => c.category).join(', ')}.`);
  if (s.day < 4) notes.push('It is early in the month, so one purchase can swing these numbers.');
  return { headline, drivers, notes, overall: { spent: s.spent, prevToDate: s.prevToDate, delta, pct } };
}
