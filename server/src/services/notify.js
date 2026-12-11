import { log } from '../lib/logger.js';
// One place that decides how a user hears about something: email, web push, or both.
export function createNotifier({ prisma, spend, mail, push }) {
  async function notifyUser(user, { subject, text, title, body, url = '/' }) {
    const result = { email: false, push: 0 };
    if (user.email) {
      try { await mail.sendMail(user.email, subject, text); result.email = true; } catch (e) { log.error('mail.send_failed', { kind: 'notification', userId: user.id, reason: e.message }); }
    }
    result.push = await push.sendToUser(user.id, { title, body, url }).catch(() => 0);
    return result;
  }

  // One alert per budget, per threshold, per month (AlertLog has a unique key). Returns how many alerts went out.
  async function checkAlerts(userId) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return 0;
    if (!user.email && !(await push.hasSubscriptions(userId))) return 0; // nobody to tell, so do not burn the alert
    const ym = new Date().toISOString().slice(0, 7);
    let sent = 0;
    for (const b of await spend.budgetStatus(userId)) {
      const level = b.pct >= 100 ? 100 : b.pct >= 80 ? 80 : 0;
      if (!level) continue;
      try { await prisma.alertLog.create({ data: { userId, key: `${ym}:${b.category}:${level}` } }); }
      catch (e) { if (e.code === 'P2002') continue; throw e; }
      const title = level === 100 ? `You are over your ${b.category} budget` : `${b.category} budget is at ${b.pct}%`;
      const detail = `You have spent ₹${Math.round(b.spent)} of your ₹${Math.round(b.budget)} ${b.category} budget this month.`;
      await notifyUser(user, { subject: title, text: `Hi ${user.name},\n\n${detail}\n\n- FinSight`, title, body: detail, url: '/budgets' });
      sent++;
    }
    return sent;
  }
  return { notifyUser, checkAlerts };
}
