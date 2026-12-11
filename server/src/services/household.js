import crypto from 'crypto';
import { HttpError } from '../middleware/errors.js';
import { monthRange } from '../lib/finance.js';
import { round2 } from '../lib/decimal.js';

const code = () => Array.from(crypto.randomBytes(6), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');

// A household shares ONLY budgets and the transactions each person marks "shared". Everything else stays private.
export function createHousehold({ prisma }) {
  const need = async (userId) => {
    const u = await prisma.user.findUnique({ where: { id: userId } });
    if (!u?.householdId) throw new HttpError(404, 'You are not in a household');
    return u;
  };
  return {
    async create(userId, name) {
      const me = await prisma.user.findUnique({ where: { id: userId } });
      if (me.householdId) throw new HttpError(409, 'You are already in a household. Leave it first.');
      const h = await prisma.household.create({ data: { name, inviteCode: code() } });
      await prisma.user.update({ where: { id: userId }, data: { householdId: h.id } });
      return h;
    },
    async join(userId, inviteCode) {
      const me = await prisma.user.findUnique({ where: { id: userId } });
      if (me.householdId) throw new HttpError(409, 'You are already in a household. Leave it first.');
      const h = await prisma.household.findUnique({ where: { inviteCode: inviteCode.trim().toUpperCase() } });
      if (!h) throw new HttpError(404, 'Invite code not found');
      if ((await prisma.user.count({ where: { householdId: h.id } })) >= 6) throw new HttpError(400, 'This household is full (6 members)');
      await prisma.user.update({ where: { id: userId }, data: { householdId: h.id } });
      return h;
    },
    async leave(userId) {
      const me = await need(userId);
      await prisma.user.update({ where: { id: userId }, data: { householdId: null } });
      if ((await prisma.user.count({ where: { householdId: me.householdId } })) === 0) await prisma.household.delete({ where: { id: me.householdId } });
    },
    async setBudget(userId, categoryName, amount) {
      const me = await need(userId);
      return prisma.householdBudget.upsert({ where: { householdId_categoryName: { householdId: me.householdId, categoryName } }, update: { amount }, create: { householdId: me.householdId, categoryName, amount } });
    },
    async summary(userId, ym) {
      const me = await need(userId);
      const [h, members, budgets] = await Promise.all([
        prisma.household.findUnique({ where: { id: me.householdId } }),
        prisma.user.findMany({ where: { householdId: me.householdId } }),
        prisma.householdBudget.findMany({ where: { householdId: me.householdId } }),
      ]);
      const r = monthRange(ym), ids = members.map((m) => m.id);
      const txs = await prisma.transaction.findMany({ where: { userId: { in: ids }, shared: true, type: 'expense', date: { gte: r.gte, lt: r.lt } }, include: { category: true }, orderBy: { date: 'desc' } });
      const by = {}, perMember = {};
      for (const t of txs) {
        by[t.category.name] = round2((by[t.category.name] || 0) + t.amount);
        perMember[t.userId] = round2((perMember[t.userId] || 0) + t.amount);
      }
      const names = Object.fromEntries(members.map((m) => [m.id, m.name]));
      const total = round2(txs.reduce((s, t) => s + t.amount, 0));
      const status = budgets.map((b) => ({ category: b.categoryName, budget: b.amount, spent: by[b.categoryName] || 0, pct: Math.round(((by[b.categoryName] || 0) / b.amount) * 100) }));
      const fair = members.length ? total / members.length : 0;
      return {
        household: { id: h.id, name: h.name, inviteCode: h.inviteCode },
        members: members.map((m) => ({ id: m.id, name: m.name, paid: perMember[m.id] || 0, balance: round2((perMember[m.id] || 0) - fair), you: m.id === userId })),
        budgets: status, total,
        recent: txs.slice(0, 15).map((t) => ({ id: t.id, who: names[t.userId], description: t.description, amount: t.amount, category: t.category.name, date: t.date.toISOString().slice(0, 10) })),
      };
    },
  };
}
