// Money is stored as DECIMAL(12,2) in MySQL (exact). Prisma hands those back as Decimal objects;
// we convert them to plain numbers at the data-access boundary so the rest of the code stays simple.
const isDecimal = (v) => typeof v?.toNumber === 'function' && v.constructor?.name === 'Decimal';

export function decimalsToNumbers(v) {
  if (v === null || typeof v !== 'object') return v;
  if (v instanceof Date) return v;
  if (isDecimal(v)) return v.toNumber();
  if (Array.isArray(v)) return v.map(decimalsToNumbers);
  const out = {};
  for (const k of Object.keys(v)) out[k] = decimalsToNumbers(v[k]);
  return out;
}

// Round to whole paise so sums never show 0.1 + 0.2 = 0.30000000000000004
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
