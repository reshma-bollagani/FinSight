// Turns a sentence like "Swiggy 450 yesterday" or "rent 15k on 5th" into a transaction draft. Pure, no AI.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTH_RE = MONTHS.join('|');
const DAY_RE = DAYS.join('|');
const INCOME = /\b(salary|income|credited|received|earned|refund|cashback|bonus|interest|dividend|freelance|stipend|pocket money)\b/i;
const FILLER = new Set(['paid', 'pay', 'spent', 'spend', 'for', 'on', 'at', 'to', 'by', 'via', 'bought', 'buy', 'of', 'a', 'an', 'the', 'my', 'from', 'in', 'got', 'received', 'credited']);
const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
const iso = (d) => d.toISOString().slice(0, 10);

export function parseQuickAdd(text, today = new Date()) {
  const original = String(text || '').trim();
  if (!original) return { error: 'Type something like "Swiggy 450 yesterday"' };
  let s = ` ${original.replace(/\s+/g, ' ')} `;
  const base = utc(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const shift = (n) => new Date(base.getTime() + n * 864e5);
  let date = base, bad = false;
  const take = (re, fn) => { const m = s.match(re); if (!m) return false; s = s.replace(re, ' '); date = fn(m); return true; };
  const past = (y, m, d) => { let c = utc(y, m, d); if (c.getUTCDate() !== d) { bad = true; return base; } if (c > base) c = utc(y - 1, m, d); return c; };
  const weekday = (name, excludeToday) => { let diff = (base.getUTCDay() - DAYS.indexOf(name.toLowerCase()) + 7) % 7; if (excludeToday && diff === 0) diff = 7; return shift(-diff); };

  take(/\bday before yesterday\b/i, () => shift(-2)) ||
  take(/\b(?:yesterday|yest)\b/i, () => shift(-1)) ||
  take(/\b(?:today|tonight)\b/i, () => base) ||
  take(/\b(\d{1,2}) days? ago\b/i, (m) => shift(-Number(m[1]))) ||
  take(/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => { const c = utc(+m[1], +m[2] - 1, +m[3]); if (c.getUTCDate() !== +m[3]) bad = true; return c; }) ||
  take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => { const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : base.getUTCFullYear(); const c = utc(y, +m[2] - 1, +m[1]); if (c.getUTCDate() !== +m[1]) { bad = true; return base; } return !m[3] && c > base ? utc(y - 1, +m[2] - 1, +m[1]) : c; }) ||
  take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_RE})[a-z]*\\b`, 'i'), (m) => past(base.getUTCFullYear(), MONTHS.indexOf(m[2].toLowerCase()), +m[1])) ||
  take(new RegExp(`\\b(${MONTH_RE})[a-z]*\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'), (m) => past(base.getUTCFullYear(), MONTHS.indexOf(m[1].toLowerCase()), +m[2])) ||
  take(new RegExp(`\\blast (${DAY_RE})\\b`, 'i'), (m) => weekday(m[1], true)) ||
  take(new RegExp(`\\b(?:on )?(${DAY_RE})\\b`, 'i'), (m) => weekday(m[1], false)) ||
  take(/\b(\d{1,2})(?:st|nd|rd|th)\b/i, (m) => { const d = +m[1]; let c = utc(base.getUTCFullYear(), base.getUTCMonth(), d); if (c > base) c = utc(base.getUTCFullYear(), base.getUTCMonth() - 1, d); if (c.getUTCDate() !== d) bad = true; return c; });
  if (bad) return { error: 'That date does not exist. Check the day and month.' };

  const income = /^\s*\+/.test(s) || INCOME.test(original);
  s = s.replace(/^\s*\+/, ' ');

  const matches = [...s.matchAll(/(₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k|lakhs?|lacs?|l)?\b/gi)];
  if (!matches.length) return { error: 'Include an amount, for example "Swiggy 450"' };
  const pick = matches.find((m) => m[1]) || matches[matches.length - 1];
  let amount = parseFloat(pick[2].replace(/,/g, ''));
  const unit = (pick[3] || '').toLowerCase();
  if (unit === 'k') amount *= 1e3; else if (unit) amount *= 1e5;
  amount = Math.round(amount * 100) / 100;
  if (!(amount > 0) || amount > 1e9) return { error: 'That amount does not look right' };
  s = s.slice(0, pick.index) + ' ' + s.slice(pick.index + pick[0].length);

  const words = s.replace(/₹|\brs\.?(?=\s|$)|\binr\b/gi, ' ').replace(/[+]/g, ' ').split(' ').filter(Boolean);
  while (words.length && FILLER.has(words[0].toLowerCase())) words.shift();
  while (words.length && FILLER.has(words[words.length - 1].toLowerCase())) words.pop();
  let description = words.join(' ').trim();
  description = description ? description[0].toUpperCase() + description.slice(1) : income ? 'Income' : 'Expense';
  return { type: income ? 'income' : 'expense', amount, description: description.slice(0, 120), date: iso(date) };
}
