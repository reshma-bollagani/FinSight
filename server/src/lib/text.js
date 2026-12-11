// Turns "Swiggy order #4821" and "SWIGGY ORDER 5530" into the same key, so repeated merchants can be recognised.
export const normDesc = (s) => String(s || '').toLowerCase().replace(/[0-9#*_\-./\\]+/g, ' ').replace(/\s+/g, ' ').trim();
export const dayKey = (d) => d.toISOString().slice(0, 10);
export const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
export const stddev = (a) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
