import { monthRange } from '../lib/finance.js';

const monthParam = { type: 'STRING', description: 'YYYY-MM, defaults to current month' };
const day = (d) => d.toISOString().slice(0, 10);

// Functions the AI may call. `userId` is injected by the server from the login token: the model can never choose whose data to read.
export function createChatTools({ prisma, spend, planner, anomalies }) {
  const tools = {
    get_spend_by_category: (uid, a) => spend.spendByCategory(uid, a.month),
    get_monthly_totals: (uid, a) => spend.monthTotals(uid, Math.min(12, Math.max(1, Number(a.months) || 6))),
    get_budget_status: (uid, a) => spend.budgetStatus(uid, a.month),
    get_top_transactions: async (uid, a) => {
      const r = monthRange(a.month);
      return (await prisma.transaction.findMany({ where: { userId: uid, type: 'expense', date: { gte: r.gte, lt: r.lt } }, orderBy: { amount: 'desc' }, take: 5, include: { category: true } }))
        .map((t) => ({ description: t.description, amount: t.amount, category: t.category.name, date: day(t.date) }));
    },
    // "What was my biggest Swiggy order?": search by words in the description, optionally limited to a month or category
    search_transactions: async (uid, a) => {
      const where = { userId: uid, ...(a.query && { description: { contains: String(a.query).slice(0, 60) } }), ...(a.type && { type: a.type === 'income' ? 'income' : 'expense' }) };
      if (a.month) { const r = monthRange(a.month); where.date = { gte: r.gte, lt: r.lt }; }
      let rows = await prisma.transaction.findMany({ where, include: { category: true }, orderBy: { date: 'desc' }, take: 500 });
      if (a.category) rows = rows.filter((t) => t.category.name.toLowerCase() === String(a.category).toLowerCase());
      const total = Math.round(rows.reduce((s, t) => s + t.amount, 0) * 100) / 100;
      const sorted = a.sort === 'amount' ? [...rows].sort((x, y) => y.amount - x.amount) : rows;
      const limit = Math.min(10, Math.max(1, Number(a.limit) || 5));
      return { count: rows.length, totalAmount: total, transactions: sorted.slice(0, limit).map((t) => ({ description: t.description, amount: t.amount, type: t.type, category: t.category.name, date: day(t.date) })) };
    },
    // "Can I afford a 40,000 phone?" is answered by the same code as the Planner page, never by the model's own arithmetic
    check_affordability: async (uid, a) => {
      const amount = Number(a.amount);
      if (!(amount > 0)) return { error: 'amount must be a positive number' };
      const r = await planner.affordability(uid, { amount, balance: a.balance > 0 ? Number(a.balance) : null });
      return { verdict: r.verdict, summary: r.summary, purchase: r.amount, balanceUsed: r.balance, balanceIsEstimate: r.balanceEstimated, upcomingBills: r.obligations, goalSavingsReserved: r.goalsReserved, safetyBuffer: r.buffer, spareAfterPurchase: r.after };
    },
    get_cashflow_forecast: async (uid) => {
      const f = await planner.cashflow(uid);
      return { startBalance: f.startBalance, balanceIsEstimate: f.balanceEstimated, daysUntilBalanceRunsOut: f.runwayDays, outlook: f.horizons.map((h) => ({ days: h.day, expectedBalance: h.balance, worstCase: h.low, bestCase: h.high })) };
    },
    get_unusual_spending: async (uid) => (await anomalies.list(uid, 'new')).items.slice(0, 5).map((a) => ({ title: a.title, detail: a.detail, amount: a.amount })),
    get_goals: async (uid) => (await prisma.goal.findMany({ where: { userId: uid } })).map((g) => ({ name: g.name, target: g.target, saved: g.saved, deadline: day(g.deadline) })),
    get_recurring: async (uid) => (await prisma.recurringRule.findMany({ where: { userId: uid, active: true }, include: { category: true } }))
      .map((r) => ({ description: r.description, amount: r.amount, type: r.type, category: r.category.name, frequency: r.frequency, nextRun: day(r.nextRun) })),
  };
  const declarations = [
    { name: 'get_spend_by_category', description: 'Expense totals per category for a month', parameters: { type: 'OBJECT', properties: { month: monthParam } } },
    { name: 'get_monthly_totals', description: 'Income and expense totals for the last N months', parameters: { type: 'OBJECT', properties: { months: { type: 'NUMBER' } } } },
    { name: 'get_budget_status', description: 'Budget vs spent for each category in a month', parameters: { type: 'OBJECT', properties: { month: monthParam } } },
    { name: 'get_top_transactions', description: 'Five largest expenses in a month', parameters: { type: 'OBJECT', properties: { month: monthParam } } },
    { name: 'search_transactions', description: 'Find individual transactions by words in the description (e.g. "swiggy"), optionally for one month, one category, or income/expense. Returns count, total and the matching transactions. Use sort="amount" for the biggest ones.', parameters: { type: 'OBJECT', properties: { query: { type: 'STRING' }, month: monthParam, category: { type: 'STRING' }, type: { type: 'STRING', description: 'income or expense' }, sort: { type: 'STRING', description: 'amount or date' }, limit: { type: 'NUMBER' } } } },
    { name: 'check_affordability', description: 'Decide whether the user can afford a purchase, using their balance, upcoming bills, goal savings and safety buffer. Always use this for "can I afford X" questions.', parameters: { type: 'OBJECT', properties: { amount: { type: 'NUMBER', description: 'Purchase price in rupees' }, balance: { type: 'NUMBER', description: 'Current bank balance if the user stated one' } }, required: ['amount'] } },
    { name: 'get_cashflow_forecast', description: 'Projected balance after 30, 60 and 90 days, with worst and best cases, and how many days until the balance would run out', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'get_unusual_spending', description: 'Unreviewed unusual or suspicious charges (very large, duplicate, new merchant, category spike)', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'get_goals', description: 'Savings goals with target, saved amount and deadline', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'get_recurring', description: 'Active recurring payments and income with next run date', parameters: { type: 'OBJECT', properties: {} } },
  ];
  return { tools, declarations };
}
