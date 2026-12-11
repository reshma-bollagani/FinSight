// Rule-based unusual-spending detection. Every rule is simple enough to explain in one sentence.
import { normDesc, mean, median, dayKey } from './text.js';
import { round2 } from './decimal.js';

const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const DAY = 864e5;

// txs: [{ id, date, type, amount, description, category }]. Only recent activity is judged, so a first scan does not flood the user.
export function detectAnomalies(txs, now = new Date(), { windowDays = 90 } = {}) {
  const out = [], spend = txs.filter((t) => t.type === 'expense').sort((a, b) => a.date - b.date);
  if (!spend.length) return out;
  const since = now.getTime() - windowDays * DAY, recent = (t) => t.date.getTime() >= since;
  const overallMedian = median(spend.map((t) => t.amount));

  // 1. Much larger than usual for its category
  for (const t of spend.filter(recent)) {
    const others = spend.filter((o) => o.id !== t.id && o.category === t.category).map((o) => o.amount);
    if (others.length < 3) continue;
    const avg = mean(others);
    if (t.amount >= 3 * avg && t.amount >= 1000) out.push({
      key: `large:${t.id}`, type: 'large', severity: 'danger', transactionId: t.id, amount: t.amount,
      title: `Unusually large ${t.category} charge`, detail: `${t.description} was ${inr(t.amount)}, about ${Math.round(t.amount / avg)}x your usual ${t.category} spend of ${inr(avg)}.`,
    });
  }

  // 2. Possible duplicate: same merchant and amount within 72 hours
  for (let i = 0; i < spend.length; i++) for (let j = i + 1; j < spend.length; j++) {
    const a = spend[i], b = spend[j];
    if (b.date - a.date > 3 * DAY) break;
    if (recent(b) && a.amount === b.amount && normDesc(a.description) === normDesc(b.description)) out.push({
      key: `duplicate:${b.id}`, type: 'duplicate', severity: 'warn', transactionId: b.id, amount: b.amount,
      title: 'Possible duplicate charge', detail: `${b.description} for ${inr(b.amount)} appears twice within 3 days (${dayKey(a.date)} and ${dayKey(b.date)}).`,
    });
  }

  // 3. A first-time merchant with a big amount
  if (spend.length >= 10) {
    const seen = new Map();
    for (const t of spend) {
      const k = normDesc(t.description);
      if (!seen.has(k)) {
        seen.set(k, t.id);
        if (recent(t) && t.date.getTime() >= now.getTime() - 30 * DAY && t.amount >= 2000 && t.amount >= 3 * overallMedian) out.push({
          key: `new_merchant:${t.id}`, type: 'new_merchant', severity: 'warn', transactionId: t.id, amount: t.amount,
          title: 'Big first-time purchase', detail: `${t.description} (${inr(t.amount)}) is the first time you have paid this merchant, and it is about ${Math.round(t.amount / Math.max(1, overallMedian))}x your typical purchase.`,
        });
      }
    }
  }

  // 4. A category running far above its usual month
  const ym = (d) => d.toISOString().slice(0, 7), curKey = ym(now), byMonth = {};
  for (const t of spend) { const m = (byMonth[t.category] ??= {}); m[ym(t.date)] = (m[ym(t.date)] || 0) + t.amount; }
  for (const [cat, months] of Object.entries(byMonth)) {
    const prev = Object.entries(months).filter(([k]) => k < curKey).sort().slice(-3).map(([, v]) => v), cur = months[curKey] || 0;
    if (!prev.length || !cur) continue;
    const avg = mean(prev);
    if (cur >= 2 * avg && cur - avg >= 1500) out.push({
      key: `spike:${curKey}:${cat}`, type: 'spike', severity: 'warn', transactionId: null, amount: round2(cur), category: cat,
      title: `${cat} spending is spiking`, detail: `${inr(cur)} so far this month, against about ${inr(avg)} in a typical month.`,
    });
  }
  return out;
}
