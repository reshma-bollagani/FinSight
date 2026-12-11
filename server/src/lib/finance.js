// Pure business logic (no database), so it can be unit tested.
import crypto from 'crypto';

export const daysInMonth = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();

export function forecast(spent, totalBudget, now = new Date()) {
  const day = now.getUTCDate();
  if (day < 4) return { enough: false }; // too early in the month to project
  const projected = Math.round((spent / day) * daysInMonth(now));
  return { enough: true, projected, overBy: totalBudget ? Math.max(0, projected - totalBudget) : null };
}

// anchorDay keeps "the 31st" as the 31st even after a short month (Feb 28 -> Mar 31)
export function advance(date, freq, anchorDay) {
  const d = new Date(date);
  if (freq === 'weekly') { d.setUTCDate(d.getUTCDate() + 7); return d; }
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)).getUTCDate();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(anchorDay, lastDay)));
}

// Every run that should have happened by `now` (catches up after downtime)
export function dueRuns(nextRun, freq, now = new Date(), anchorDay = nextRun.getUTCDate()) {
  const dates = [];
  let next = nextRun;
  while (next <= now) { dates.push(next); next = advance(next, freq, anchorDay); }
  return { dates, next };
}

export function rowHash(userId, r) {
  const desc = r.description.toLowerCase().replace(/\s+/g, ' ').trim();
  return crypto.createHash('sha1').update(`${userId}|${r.date}|${r.amount}|${desc}`).digest('hex');
}

export const budgetLevel = (pct) => (pct >= 100 ? 100 : pct >= 80 ? 80 : 0);

export function goalPlan(target, saved, deadline, now = Date.now()) {
  const remaining = Math.max(0, target - saved);
  const monthsLeft = Math.max(1, Math.ceil((new Date(deadline) - now) / (30.44 * 864e5)));
  return {
    remaining, monthsLeft, requiredMonthly: Math.ceil(remaining / monthsLeft),
    pct: Math.min(100, Math.round((saved / target) * 100)), overdue: new Date(deadline) < now && remaining > 0,
  };
}

export function monthRange(ym, now = new Date()) {
  const [y, m] = (ym || now.toISOString().slice(0, 7)).split('-').map(Number);
  return { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)), y, m };
}

// The most recent Monday 03:00 UTC (08:30 in India). A weekly job that wakes up late still knows which week it owes.
export function weeklyDueAt(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 3, 0, 0));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d > now ? new Date(d.getTime() - 7 * 864e5) : d;
}
