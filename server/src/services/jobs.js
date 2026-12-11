import { dueRuns, weeklyDueAt } from '../lib/finance.js';
import { round2 } from '../lib/decimal.js';
import { log } from '../lib/logger.js';

// Scheduled work. Every job is idempotent and catches up, so it is safe to run often (and to run late on a host that sleeps).
export function createJobs({ prisma, notifier, now = () => new Date() }) {
  async function runRecurring() {
    const at = now();
    const due = await prisma.recurringRule.findMany({ where: { active: true, nextRun: { lte: at } } });
    let created = 0;
    for (const r of due) {
      const { dates, next } = dueRuns(r.nextRun, r.frequency, at, r.dayOfMonth);
      // Transactions and the new nextRun commit together, so a crash can never duplicate a payment
      await prisma.$transaction([
        prisma.transaction.createMany({ data: dates.map((date) => ({ userId: r.userId, categoryId: r.categoryId, type: r.type, amount: r.amount, description: r.description, date })) }),
        prisma.recurringRule.update({ where: { id: r.id }, data: { nextRun: next } }),
      ]);
      created += dates.length;
      if (r.type === 'expense') await notifier.checkAlerts(r.userId).catch((e) => log.error('job.alert_failed', { userId: r.userId, reason: e.message }));
    }
    return created;
  }

  async function runWeekly() {
    const at = now(), dueAt = weeklyDueAt(at);
    const users = await prisma.user.findMany({ where: { lastWeeklySent: { lt: dueAt } } });
    let sent = 0;
    for (const u of users) {
      try {
        const txs = await prisma.transaction.findMany({ where: { userId: u.id, type: 'expense', date: { gte: new Date(at.getTime() - 7 * 864e5), lte: at } }, include: { category: true } });
        if (txs.length) {
          const by = {};
          txs.forEach((t) => { by[t.category.name] = round2((by[t.category.name] || 0) + t.amount); });
          const total = round2(txs.reduce((s, t) => s + t.amount, 0));
          const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3);
          const lines = top.map(([c, v]) => `  ${c}: ₹${Math.round(v)}`).join('\n');
          await notifier.notifyUser(u, { subject: 'Your weekly spending summary', text: `Hi ${u.name},\n\nYou spent ₹${Math.round(total)} in the last 7 days.\nTop categories:\n${lines}\n\n- FinSight`, title: 'Your week in numbers', body: `You spent ₹${Math.round(total)}. Top: ${top.map(([c, v]) => `${c} ₹${Math.round(v)}`).join(', ')}.`, url: '/analytics' });
          sent++;
        }
        await prisma.user.update({ where: { id: u.id }, data: { lastWeeklySent: at } });
      } catch (e) { log.error('job.weekly_failed', { userId: u.id, reason: e.message }); }
    }
    return sent;
  }

  async function runAll() {
    const out = { recurring: await runRecurring(), weekly: await runWeekly() };
    if (out.recurring || out.weekly) log.info('job.run', out);
    return out;
  }
  return { runRecurring, runWeekly, runAll };
}

export function startScheduler(jobs, cron) {
  const tick = () => jobs.runAll().catch((e) => log.error('job.scheduler_failed', { reason: e.message }));
  cron.schedule('*/30 * * * *', tick);
  tick(); // on boot too, for hosts that sleep
}
