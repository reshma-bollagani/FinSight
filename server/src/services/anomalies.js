import { detectAnomalies } from '../lib/anomaly.js';
import { log } from '../lib/logger.js';

export const ANOMALY_STATUSES = ['new', 'reviewed', 'confirmed', 'dismissed'];

// Findings are stored once per key, so a rescan never duplicates them and a dismissed one stays dismissed.
export function createAnomalies({ prisma, notifier, now = () => new Date() }) {
  async function scan(userId) {
    const at = now();
    const txs = (await prisma.transaction.findMany({ where: { userId }, include: { category: true } }))
      .map((t) => ({ id: t.id, date: t.date, type: t.type, amount: t.amount, description: t.description, category: t.category.name }));
    const found = detectAnomalies(txs, at);
    const existing = new Set((await prisma.anomaly.findMany({ where: { userId } })).map((a) => a.key));
    const fresh = found.filter((a) => !existing.has(a.key));
    if (fresh.length) await prisma.anomaly.createMany({ data: fresh.map((a) => ({ userId, key: a.key, type: a.type, severity: a.severity, title: a.title, detail: a.detail, amount: a.amount, transactionId: a.transactionId })), skipDuplicates: true });
    if (fresh.length) log.info('anomaly.found', { userId, created: fresh.length, types: [...new Set(fresh.map((a) => a.type))] });
    return { created: fresh.length, fresh, total: found.length };
  }

  // After a new transaction: scan, and tell the user straight away if THAT purchase looks wrong
  async function scanAndNotify(userId, transactionId) {
    const { fresh } = await scan(userId);
    const hit = fresh.find((a) => a.transactionId === transactionId);
    if (!hit) return null;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (user) await notifier.notifyUser(user, { subject: hit.title, text: `Hi ${user.name},\n\n${hit.detail}\n\nIf this is expected, mark it as reviewed in FinSight.\n\n- FinSight`, title: hit.title, body: hit.detail, url: '/anomalies' });
    return hit;
  }

  async function list(userId, status) {
    const where = { userId, ...(status && { status }) };
    const [items, all] = await Promise.all([prisma.anomaly.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 }), prisma.anomaly.findMany({ where: { userId } })]);
    const counts = Object.fromEntries(ANOMALY_STATUSES.map((s) => [s, all.filter((a) => a.status === s).length]));
    const txIds = items.map((a) => a.transactionId).filter(Boolean);
    const txs = txIds.length ? await prisma.transaction.findMany({ where: { userId, id: { in: txIds } }, include: { category: true } }) : [];
    const byId = Object.fromEntries(txs.map((t) => [t.id, t]));
    return { counts, items: items.map((a) => ({ ...a, transaction: a.transactionId ? byId[a.transactionId] ?? null : null })) };
  }

  async function review(userId, id, status) {
    const { count } = await prisma.anomaly.updateMany({ where: { id, userId }, data: { status, reviewedAt: status === 'new' ? null : now() } });
    return count > 0;
  }
  return { scan, scanAndNotify, list, review };
}
