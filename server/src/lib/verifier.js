// Claim verifier: finds every figure an AI answer states and checks that it exists in the data we gave the AI.
// The AI is allowed to word things. It is not allowed to invent or change a number, and this proves it.
import { round2 } from './decimal.js';

const SUFFIX = { k: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7, cr: 1e7, m: 1e6 };
const NUM = '[0-9]+(?:,[0-9]+)*(?:\\.[0-9]+)?';
const toNumber = (raw, suffix) => parseFloat(raw.replace(/,/g, '')) * (suffix ? SUFFIX[suffix.toLowerCase()] || 1 : 1);

// Returns [{ token, value, unit }]. Dates, "30 days", years, ids and small counts are not claims about money, so they are ignored.
export function extractClaims(text) {
  let t = String(text || '')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')                                  // ISO dates
    .replace(/\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi, ' ') // 14 Oct
    .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b/gi, ' ')           // Oct 14
    .replace(/\bday\s+\d+(?:\s+of\s+\d+)?/gi, ' ')                           // day 14 of 31
    .replace(new RegExp(`\\b${NUM}\\s*(?:days?|weeks?|months?|years?|hours?|mins?|minutes?)\\b`, 'gi'), ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ');
  const claims = [], taken = [];
  const free = (s, e) => !taken.some(([a, b]) => s < b && e > a);
  const add = (m, value, unit) => { claims.push({ token: m[0].trim(), value, unit }); taken.push([m.index, m.index + m[0].length]); };

  for (const m of t.matchAll(new RegExp(`(?:₹|rs\\.?|inr)\\s*(${NUM})(?:\\s*(k|lakhs?|lacs?|crores?|cr)\\b)?`, 'gi'))) add(m, toNumber(m[1], m[2]), 'currency');
  for (const m of t.matchAll(new RegExp(`(${NUM})\\s*%`, 'g'))) if (free(m.index, m.index + m[0].length)) add(m, toNumber(m[1]), 'percent');
  for (const m of t.matchAll(new RegExp(`\\b(${NUM})\\s*(k|lakhs?|lacs?|crores?)\\b`, 'gi'))) if (free(m.index, m.index + m[0].length)) add(m, toNumber(m[1], m[2]), 'currency');
  // Bare numbers: only large ones are treated as money ("spent 12,400"). Small ones are counts like "top 3".
  for (const m of t.matchAll(new RegExp(`(?<![\\w.])(${NUM})(?![\\w%])`, 'g'))) {
    if (!free(m.index, m.index + m[0].length)) continue;
    const v = toNumber(m[1]);
    if (v >= 100) add(m, v, 'number');
  }
  return claims;
}

// Collects every number from strings and nested objects/arrays into one flat list of evidence.
export function collectNumbers(...sources) {
  const out = [];
  const walk = (x) => {
    if (x == null) return;
    if (typeof x === 'number') { if (Number.isFinite(x)) out.push(Math.abs(x)); return; }
    if (typeof x === 'string') { for (const m of x.matchAll(new RegExp(NUM, 'g'))) out.push(toNumber(m[0])); return; }
    if (x instanceof Date) return;
    if (Array.isArray(x)) return x.forEach(walk);
    if (typeof x === 'object') Object.values(x).forEach(walk);
  };
  sources.forEach(walk);
  return out;
}

const close = (a, b, tol) => Math.abs(a - b) <= Math.max(1, tol * Math.max(Math.abs(a), Math.abs(b)));

// ok = every checked figure appears in the evidence (±1% or ₹1 for rounding).
export function verifyText(text, evidence, { tolerance = 0.01 } = {}) {
  const claims = extractClaims(text), pool = Array.isArray(evidence) ? evidence : collectNumbers(evidence);
  const unsupported = claims.filter((c) => !pool.some((n) => close(c.value, n, tolerance))).map((c) => c.token);
  return { ok: unsupported.length === 0, checked: claims.length, unsupported: [...new Set(unsupported)], verifiedCount: round2(claims.length - unsupported.length) };
}
