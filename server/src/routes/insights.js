import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errors.js';
import { validate, monthStr } from '../middleware/validate.js';
import { forecast, monthRange } from '../lib/finance.js';
import { buildSnapshot, explainChange } from '../lib/snapshot.js';
import { round2 } from '../lib/decimal.js';
import { verifyText } from '../lib/verifier.js';
import { log } from '../lib/logger.js';

const key = (d) => d.toISOString().slice(0, 7);

export function insightRoutes({ prisma, limiters, spend, insights, ai }) {
  const r = Router();
  const h = asyncHandler;

  r.get('/dashboard', h(async (req, res) => {
    const [trend, categories, budgets, recent] = await Promise.all([
      spend.monthTotals(req.userId), spend.spendByCategory(req.userId), spend.budgetStatus(req.userId),
      prisma.transaction.findMany({ where: { userId: req.userId }, include: { category: true }, orderBy: { date: 'desc' }, take: 6 }),
    ]);
    const cur = trend[trend.length - 1];
    res.json({ trend, categories, budgets, recent, current: cur, forecast: forecast(cur.expense, budgets.reduce((s, b) => s + b.budget, 0)) });
  }));

  // "Why did this change?" Numbers come from code; the AI may only reword them (and may fail without breaking this).
  r.get('/explain', limiters.ai, h(async (req, res) => {
    const out = explainChange(await buildSnapshot(prisma, req.userId));
    let narrative = null;
    if (out.drivers.length) {
      try {
        narrative = await ai.generateText(`Reword these facts as 2 short, friendly sentences for an Indian user (currency ₹). Use ONLY the facts given, do not add or change any number, plain text.\nFACTS: ${JSON.stringify({ headline: out.headline, notes: out.notes })}`);
        if (narrative && !verifyText(narrative, out).ok) { log.warn('ai.unverified', { feature: 'explain' }); narrative = null; } // the AI changed a number, so only the computed explanation is shown
      } catch (e) { log.warn('ai.fallback', { feature: 'explain', reason: e.message }); }
    }
    res.json({ ...out, narrative, verified: !!narrative });
  }));

  r.get('/insights', limiters.ai, validate({ query: z.object({ refresh: z.string().optional() }) }), h(async (req, res) => res.json(await insights.get(req.userId, !!req.valid.query.refresh))));

  r.get('/analytics', h(async (req, res) => {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
    const txs = await prisma.transaction.findMany({ where: { userId: req.userId, date: { gte: start } }, include: { category: true } });
    const months = [...Array(6)].map((_, i) => key(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1))));
    const cur = months[5], prev = months[4], cutoff = Date.now() - 90 * 864e5;
    const mom = {}, trends = {}, weekday = Array(7).fill(0);
    let income = 0, expense = 0;
    for (const t of txs) {
      const m = key(t.date);
      if (t.type === 'expense') {
        const c = t.category.name;
        trends[c] ??= { category: c, color: t.category.color, values: Array(6).fill(0) };
        trends[c].values[months.indexOf(m)] = round2(trends[c].values[months.indexOf(m)] + t.amount);
        if (m === cur || m === prev) { mom[c] ??= { category: c, current: 0, previous: 0 }; mom[c][m === cur ? 'current' : 'previous'] = round2(mom[c][m === cur ? 'current' : 'previous'] + t.amount); }
        if (t.date.getTime() >= cutoff) weekday[t.date.getUTCDay()] = round2(weekday[t.date.getUTCDay()] + t.amount);
      }
      if (m === cur) t.type === 'income' ? (income = round2(income + t.amount)) : (expense = round2(expense + t.amount));
    }
    res.json({ months, mom: Object.values(mom), trends: Object.values(trends), weekday, income, expense, savingsRate: income ? Math.round(((income - expense) / income) * 100) : null });
  }));

  // Spending calendar: one entry per day with the total, a 0-4 heat level (square-root scale, so one huge rent day does not wash out the rest), and that day's transactions
  r.get('/calendar', validate({ query: z.object({ month: monthStr.optional() }) }), h(async (req, res) => {
    const range = monthRange(req.valid.query.month);
    const txs = await prisma.transaction.findMany({ where: { userId: req.userId, date: { gte: range.gte, lt: range.lt } }, include: { category: true }, orderBy: { date: 'asc' } });
    const days = {};
    for (const t of txs) {
      const d = t.date.toISOString().slice(0, 10);
      const e = (days[d] ??= { date: d, spent: 0, income: 0, count: 0, items: [] });
      if (t.type === 'expense') e.spent = round2(e.spent + t.amount); else e.income = round2(e.income + t.amount);
      e.count++;
      if (e.items.length < 12) e.items.push({ id: t.id, description: t.description, amount: t.amount, type: t.type, category: t.category.name, color: t.category.color });
    }
    const list = Object.values(days);
    const max = Math.max(0, ...list.map((d) => d.spent));
    list.forEach((d) => { d.level = !d.spent || !max ? 0 : Math.min(4, Math.ceil(Math.sqrt(d.spent / max) * 4)); });
    const total = round2(list.reduce((s, d) => s + d.spent, 0));
    res.json({ month: `${range.y}-${String(range.m).padStart(2, '0')}`, days: list, total, busiest: list.reduce((a, b) => (b.spent > (a?.spent ?? 0) ? b : a), null)?.date ?? null });
  }));
  return r;
}
