import { monthRange } from '../lib/finance.js';
import { round2 } from '../lib/decimal.js';

export function createSpend(prisma) {
  async function spendByCategory(userId, ym) {
    const r = monthRange(ym);
    const txs = await prisma.transaction.findMany({ where: { userId, type: 'expense', date: { gte: r.gte, lt: r.lt } }, include: { category: true } });
    const map = {};
    for (const t of txs) {
      map[t.category.name] ??= { category: t.category.name, color: t.category.color, spent: 0 };
      map[t.category.name].spent = round2(map[t.category.name].spent + t.amount);
    }
    return Object.values(map).sort((a, b) => b.spent - a.spent);
  }
  async function budgetStatus(userId, ym) {
    const [budgets, spend] = await Promise.all([prisma.budget.findMany({ where: { userId }, include: { category: true } }), spendByCategory(userId, ym)]);
    return budgets.map((b) => {
      const spent = spend.find((s) => s.category === b.category.name)?.spent ?? 0;
      return { categoryId: b.categoryId, category: b.category.name, color: b.category.color, icon: b.category.icon, essential: !!b.category.essential, budget: b.amount, spent, pct: Math.round((spent / b.amount) * 100) };
    });
  }
  async function monthTotals(userId, months = 6) {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
    const txs = await prisma.transaction.findMany({ where: { userId, date: { gte: start } } });
    const out = [];
    for (let i = 0; i < months; i++) out.push({ month: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1)).toISOString().slice(0, 7), income: 0, expense: 0 });
    for (const t of txs) {
      const row = out.find((o) => o.month === t.date.toISOString().slice(0, 7));
      if (row) row[t.type] = round2(row[t.type] + t.amount);
    }
    return out;
  }
  return { spendByCategory, budgetStatus, monthTotals };
}
