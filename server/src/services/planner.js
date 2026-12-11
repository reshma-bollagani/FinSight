import { evaluateAffordability, cashflowForecast } from '../lib/planner.js';
import { detectRecurring } from '../lib/recurringDetect.js';
import { monthlyReview } from '../lib/review.js';
import { goalPlan } from '../lib/finance.js';
import { round2 } from '../lib/decimal.js';

const DAY = 864e5;

// Gathers the user's data and hands it to the pure functions in lib/.
export function createPlanner({ prisma, now = () => new Date() }) {
  const loadTxs = async (userId, since) =>
    (await prisma.transaction.findMany({ where: { userId, date: { gte: since } }, include: { category: true } }))
      .map((t) => ({ id: t.id, date: t.date, type: t.type, amount: t.amount, description: t.description, category: t.category.name, categoryId: t.categoryId }));

  // Everything recorded in FinSight, income minus spending. A guess, and labelled as one when the user did not enter a balance.
  async function estimateBalance(userId) {
    const all = await prisma.transaction.findMany({ where: { userId } });
    return round2(all.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0));
  }

  async function monthlyAverages(userId, at) {
    const txs = await loadTxs(userId, new Date(at.getTime() - 95 * DAY));
    const spend = txs.filter((t) => t.type === 'expense'), income = txs.filter((t) => t.type === 'income');
    const first = txs.length ? Math.min(...txs.map((t) => t.date.getTime())) : at.getTime();
    const months = Math.max(1, Math.min(3, (at.getTime() - first) / (30.44 * DAY)));
    return { spend: spend.reduce((s, t) => s + t.amount, 0) / months, net: (income.reduce((s, t) => s + t.amount, 0) - spend.reduce((s, t) => s + t.amount, 0)) / months };
  }

  async function affordability(userId, { amount, balance = null, buffer = null }) {
    const at = now(), end = new Date(at.getTime() + 30 * DAY);
    const [rules, goals, avg] = await Promise.all([prisma.recurringRule.findMany({ where: { userId, active: true } }), prisma.goal.findMany({ where: { userId } }), monthlyAverages(userId, at)]);
    const obligations = rules.filter((r) => r.type === 'expense' && r.nextRun <= end).reduce((s, r) => s + r.amount, 0);
    const estimated = balance === null;
    return evaluateAffordability({
      amount, balance: estimated ? await estimateBalance(userId) : balance, balanceEstimated: estimated, obligations: round2(obligations),
      buffer: buffer ?? Math.max(10000, Math.round(avg.spend)), monthlyNet: avg.net,
      goals: goals.map((g) => ({ name: g.name, monthly: goalPlan(g.target, g.saved, g.deadline, at.getTime()).requiredMonthly })).filter((g) => g.monthly > 0),
    });
  }

  async function cashflow(userId, { balance = null } = {}) {
    const at = now(), estimated = balance === null;
    const [rules, txs] = await Promise.all([prisma.recurringRule.findMany({ where: { userId, active: true } }), loadTxs(userId, new Date(at.getTime() - 95 * DAY))]);
    return cashflowForecast({ balance: estimated ? await estimateBalance(userId) : balance, balanceEstimated: estimated, rules, txs, now: at });
  }

  async function detected(userId) {
    const [txs, rules] = await Promise.all([loadTxs(userId, new Date(now().getTime() - 200 * DAY)), prisma.recurringRule.findMany({ where: { userId } })]);
    return detectRecurring(txs, rules.map((r) => r.description), now());
  }

  async function review(userId, ym) {
    const [y, m] = ym.split('-').map(Number);
    const [txs, budgets, essentials] = await Promise.all([
      loadTxs(userId, new Date(Date.UTC(y, m - 2, 1))), prisma.budget.findMany({ where: { userId }, include: { category: true } }),
      prisma.category.findMany({ where: { userId, essential: true } }),
    ]);
    return monthlyReview({ txs: txs.filter((t) => t.date < new Date(Date.UTC(y, m, 1))), budgets: budgets.map((b) => ({ category: b.category.name, budget: b.amount })), ym, essentials: essentials.map((c) => c.name) });
  }
  return { affordability, cashflow, detected, review, estimateBalance };
}
