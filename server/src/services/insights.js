import { forecast } from '../lib/finance.js';
import { verifyText } from '../lib/verifier.js';
import { log } from '../lib/logger.js';

const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');

// Rules compute every number. The AI is only allowed to reword them (and we fall back to rules alone if it fails).
export function createInsights({ prisma, spend, ai }) {
  const cache = new Map();

  async function buildFacts(userId, now = new Date()) {
    const y = now.getUTCFullYear(), m = now.getUTCMonth();
    const curStart = new Date(Date.UTC(y, m, 1));
    const txs = await prisma.transaction.findMany({ where: { userId, date: { gte: new Date(Date.UTC(y, m - 1, 1)) } }, include: { category: true } });
    const cur = {}, prev = {};
    let income = 0, expense = 0;
    for (const t of txs) {
      const isCur = t.date >= curStart;
      if (t.type === 'income') { if (isCur) income += t.amount; continue; }
      const bucket = isCur ? cur : prev;
      bucket[t.category.name] = (bucket[t.category.name] || 0) + t.amount;
      if (isCur) expense += t.amount;
    }
    const budgets = await spend.budgetStatus(userId);
    const daysLeft = new Date(Date.UTC(y, m + 1, 0)).getUTCDate() - now.getUTCDate() + 1;
    const totalBudget = budgets.reduce((s, b) => s + b.budget, 0);
    return { cur, prev, income, expense, budgets, daysLeft, forecast: forecast(expense, totalBudget, now) };
  }

  function ruleInsights(f) {
    const out = [];
    for (const b of f.budgets) {
      if (b.pct >= 100 && b.spent <= b.budget) out.push({ severity: 'warn', title: `${b.category} has reached its limit`, body: `You've used the full ${inr(b.budget)} budget. Any more ${b.category.toLowerCase()} spending this month puts you over.` });
      else if (b.pct >= 100) out.push({ severity: 'danger', title: `${b.category} is over budget`, body: b.essential
        ? `You've spent ${inr(b.spent)} against a ${inr(b.budget)} limit, which is ${inr(b.spent - b.budget)} over. ${b.category} is an essential, so rather than cutting it, consider raising its budget and trimming a flexible category instead.`
        : `You've spent ${inr(b.spent)} against a ${inr(b.budget)} limit, which is ${inr(b.spent - b.budget)} over. Pausing ${b.category.toLowerCase()} spending for the rest of the month stops it growing.` });
      else if (b.pct >= 80) { const left = b.budget - b.spent; out.push({ severity: 'warn', title: `${b.category} is at ${b.pct}% of budget`, body: `${inr(left)} left for ${f.daysLeft} days, about ${inr(left / f.daysLeft)} a day.` }); }
    }
    if (f.forecast.enough && f.forecast.overBy) out.push({ severity: 'danger', title: 'On track to overspend', body: `At this pace you'll spend ${inr(f.forecast.projected)} this month, ${inr(f.forecast.overBy)} over your total budget.` });
    for (const [c, v] of Object.entries(f.cur)) {
      const p = f.prev[c];
      if (p && v > p * 1.3 && v - p > 500) out.push({ severity: 'warn', title: `${c} is up ${Math.round((v / p - 1) * 100)}%`, body: `${inr(v)} so far this month vs ${inr(p)} in all of last month.` });
    }
    if (f.income > 0) {
      const r = Math.round(((f.income - f.expense) / f.income) * 100);
      out.push(r < 10 ? { severity: 'warn', title: `Savings rate is ${r}%`, body: 'Aim to keep at least 20% of income. Start with your biggest category.' } : { severity: 'good', title: `You're saving ${r}% of your income`, body: 'Good pace. Consider moving the surplus into a savings goal.' });
    }
    if (!out.length) out.push({ severity: 'good', title: 'All clear', body: 'No budget problems so far. Set budgets for more categories to get sharper insights.' });
    return out;
  }

  async function get(userId, refresh = false) {
    const f = await buildFacts(userId);
    const insights = ruleInsights(f);
    const fp = JSON.stringify([f.cur, f.income, f.budgets.map((b) => b.budget)]);
    const hit = cache.get(userId);
    if (hit && hit.fp === fp && !refresh) return hit.data; // saves Gemini quota
    let summary = null;
    if (Object.keys(f.cur).length) {
      try {
        const facts = JSON.stringify({ spendByCategory: f.cur, lastMonth: f.prev, income: f.income, expense: f.expense, budgets: f.budgets.map((b) => ({ category: b.category, budget: b.budget, spent: b.spent })), daysLeftInMonth: f.daysLeft, forecast: f.forecast });
        const essentials = f.budgets.filter((b) => b.essential).map((b) => b.category);
        summary = await ai.generateText(`You are a friendly finance coach for an Indian user (currency ₹). Using ONLY these facts, write 2-3 short sentences about their month, then ONE concrete action for the rest of the month. Plain text, no markdown, not financial advice, never invent numbers.${essentials.length ? ` Never suggest cutting these essential categories: ${essentials.join(', ')}.` : ''}\nFacts: ${facts}`);
        // Every figure must exist in the facts. If the AI changed a number, the reworded text is thrown away and the rule-based insights stand alone.
        if (!verifyText(summary, JSON.parse(facts)).ok) { log.warn('ai.unverified', { feature: 'insights' }); summary = null; }
      } catch (e) { log.warn('ai.fallback', { feature: 'insights', reason: e.message }); }
    }
    const data = { summary, insights, source: summary ? 'ai' : 'rules', verified: !!summary };
    cache.set(userId, { fp, data });
    return data;
  }
  return { get, buildFacts, ruleInsights };
}
