// "Can I afford it?" and the 30/60/90-day cash-flow forecast. Pure functions: the caller gathers the data.
import { advance } from './finance.js';
import { normDesc, mean, stddev, dayKey } from './text.js';
import { round2 } from './decimal.js';

const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const DAY = 864e5;

export function evaluateAffordability({ amount, balance, balanceEstimated = false, obligations = 0, buffer = 10000, goals = [], monthlyNet = null }) {
  const reserved = goals.reduce((s, g) => s + g.monthly, 0);
  const free = round2(balance - obligations - reserved);   // what is truly spare before this purchase
  const after = round2(free - amount);
  const verdict = after >= buffer ? 'safe' : after >= 0 ? 'tight' : 'not_affordable';
  const shortfall = verdict === 'safe' ? 0 : round2(buffer - after);
  const months = verdict !== 'safe' && monthlyNet > 0 ? Math.ceil(shortfall / monthlyNet) : null;
  const summary = {
    safe: `Yes. After this ${inr(amount)} purchase you would still have ${inr(after)} spare, above your ${inr(buffer)} safety buffer.`,
    tight: `Tight. You can pay ${inr(amount)}, but only ${inr(after)} would be left, which is ${inr(shortfall)} below your ${inr(buffer)} safety buffer.`,
    not_affordable: `Not right now. This purchase is ${inr(-after)} more than you have spare after upcoming bills and goal savings.`,
  }[verdict];
  return {
    verdict, summary, amount, balance, balanceEstimated, obligations, goalsReserved: reserved, buffer, free, after, shortfall,
    monthsToRecover: months, goalImpacts: goals.map((g) => ({ name: g.name, monthlyReservation: g.monthly })),
    assumptions: [
      ...(balanceEstimated ? ['Your balance is estimated from all income minus all spending recorded in FinSight. Enter your real balance for a better answer.'] : []),
      'Upcoming bills are your active recurring payments due in the next 30 days.', 'Goal savings are the monthly amounts your goals need to finish on time.',
    ],
  };
}

// Expands recurring rules into dated cash movements up to `end`.
function scheduled(rules, now, end) {
  const out = [];
  for (const r of rules.filter((x) => x.active !== false)) {
    let d = new Date(r.nextRun), guard = 0;
    while (d <= end && guard++ < 400) {
      out.push({ date: d < now ? now : d, description: r.description, amount: r.amount, type: r.type });
      d = advance(d, r.frequency, r.dayOfMonth || d.getUTCDate());
    }
  }
  return out.sort((a, b) => a.date - b.date);
}

export function cashflowForecast({ balance, balanceEstimated = false, rules = [], txs = [], now = new Date(), horizons = [30, 60, 90] }) {
  const ruleKeys = new Set(rules.map((r) => normDesc(r.description)));
  const loose = txs.filter((t) => !ruleKeys.has(normDesc(t.description)));   // recurring rules are scheduled separately
  const t0 = now.getTime(), first = txs.length ? Math.min(...txs.map((t) => t.date.getTime())) : t0;
  const histDays = Math.max(7, Math.min(90, Math.ceil((t0 - first) / DAY) + 1));
  const spendDays = Math.min(60, histDays);
  const spend = loose.filter((t) => t.type === 'expense' && t0 - t.date.getTime() <= spendDays * DAY);
  const dailySpend = spend.reduce((s, t) => s + t.amount, 0) / spendDays;
  const dailyIncome = loose.filter((t) => t.type === 'income' && t0 - t.date.getTime() <= histDays * DAY).reduce((s, t) => s + t.amount, 0) / histDays;
  const weeks = [...Array(Math.min(8, Math.floor(spendDays / 7)))].map((_, w) =>
    spend.filter((t) => { const age = (t0 - t.date.getTime()) / DAY; return age >= w * 7 && age < (w + 1) * 7; }).reduce((s, t) => s + t.amount, 0));
  const weeklySd = stddev(weeks);

  const maxH = Math.max(...horizons), end = new Date(t0 + maxH * DAY), events = scheduled(rules, now, end);
  const at = (day) => {
    const cut = t0 + day * DAY, ev = events.filter((e) => e.date.getTime() <= cut);
    const inn = ev.filter((e) => e.type === 'income').reduce((s, e) => s + e.amount, 0), out = ev.filter((e) => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
    const variable = dailySpend * day, income = dailyIncome * day, band = weeklySd * Math.sqrt(day / 7);
    const mid = balance + inn - out + income - variable;
    return { day, date: dayKey(new Date(cut)), balance: round2(mid), low: round2(mid - band), high: round2(mid + band), scheduledIn: round2(inn), scheduledOut: round2(out), variableSpend: round2(variable), expectedIncome: round2(income) };
  };
  let runwayDays = null;
  for (let d = 0; d <= maxH; d++) if (at(d).balance < 0) { runwayDays = d; break; }
  return {
    startBalance: balance, balanceEstimated, dailyVariableSpend: round2(dailySpend), dailyTypicalIncome: round2(dailyIncome), volatilityPerWeek: round2(weeklySd),
    lowData: histDays < 21, horizons: horizons.map(at), series: [...Array(Math.floor(maxH / 7) + 1)].map((_, i) => at(i * 7)),
    runwayDays, upcoming: events.filter((e) => e.date.getTime() <= t0 + 30 * DAY).map((e) => ({ date: dayKey(e.date), description: e.description, amount: e.amount, type: e.type })),
  };
}
