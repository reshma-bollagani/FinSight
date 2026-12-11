// Finds subscriptions and bills hidden in plain transaction history: same merchant, similar amount, regular gaps.
import { normDesc, median, dayKey } from './text.js';
import { advance } from './finance.js';

const DAY = 864e5;
const within = (v, lo, hi) => v >= lo && v <= hi;

export function detectRecurring(txs, existingDescriptions = [], now = new Date()) {
  const tracked = new Set(existingDescriptions.map(normDesc)), groups = new Map();
  for (const t of txs) {
    const k = `${t.type}|${normDesc(t.description)}`;
    if (!normDesc(t.description) || tracked.has(normDesc(t.description))) continue;
    (groups.get(k) ?? groups.set(k, []).get(k)).push(t);
  }
  const found = [];
  for (const list of groups.values()) {
    if (list.length < 3) continue;
    list.sort((a, b) => a.date - b.date);
    const gaps = list.slice(1).map((t, i) => Math.round((t.date - list[i].date) / DAY));
    const mid = median(gaps);
    const frequency = within(mid, 6, 8) && gaps.every((g) => within(g, 5, 9)) ? 'weekly' : within(mid, 27, 34) && gaps.every((g) => within(g, 25, 37)) ? 'monthly' : null;
    if (!frequency) continue;
    const amounts = list.map((t) => t.amount), typical = median(amounts);
    if (!amounts.every((a) => Math.abs(a - typical) <= typical * 0.1)) continue;
    const last = list[list.length - 1], nextRun = advance(last.date, frequency, last.date.getUTCDate());
    if (nextRun.getTime() < now.getTime() - 2 * (frequency === 'weekly' ? 7 : 31) * DAY) continue; // stopped long ago
    const counts = {}; list.forEach((t) => { counts[t.description] = (counts[t.description] || 0) + 1; });
    found.push({
      description: Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0], type: last.type, amount: Math.round(typical * 100) / 100, frequency,
      occurrences: list.length, lastDate: dayKey(last.date), nextRun: dayKey(nextRun), category: last.category, categoryId: last.categoryId,
      confidence: Math.round(Math.min(1, 0.5 + list.length * 0.1) * 100) / 100,
    });
  }
  return found.sort((a, b) => b.confidence - a.confidence || b.amount - a.amount);
}
