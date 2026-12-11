import { log } from '../lib/logger.js';
// Direct REST calls to the Gemini API: no SDK, models discovered at runtime (Google retires them often).
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const headers = () => ({ 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY || '' });

const TIMEOUT_MS = () => Number(process.env.GEMINI_TIMEOUT_MS) || 20000;
const RETRY_DELAY_MS = () => (process.env.GEMINI_RETRY_DELAY_MS !== undefined ? Number(process.env.GEMINI_RETRY_DELAY_MS) : 600);
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One call with a hard timeout. Transient failures (rate limit, 5xx, network, timeout) are retried twice with backoff.
async function request(url, opts) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(RETRY_DELAY_MS() * attempt);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS());
    try {
      const r = await fetch(url, { ...opts, signal: ctrl.signal });
      const data = await r.json().catch(() => ({}));
      if (r.ok) return data;
      last = Object.assign(new Error(data.error?.message || `Gemini HTTP ${r.status}`), { status: r.status });
      if (!RETRYABLE.has(r.status)) throw last;
      log.warn('ai.retry', { attempt: attempt + 1, status: r.status });
    } catch (e) {
      if (e === last) throw e;
      last = e.name === 'AbortError' ? Object.assign(new Error('Gemini request timed out'), { status: 504 }) : Object.assign(e, { status: e.status ?? 503 });
    } finally { clearTimeout(timer); }
  }
  throw last;
}
export const gemini = (model, body) => request(`${BASE}/models/${model}:generateContent`, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
const textOf = (d) => (d.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('').trim();

const FALLBACK = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-flash-latest'];
let cache = { at: 0, list: [] };
export async function candidateModels() {
  const pinned = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : [];
  if (!cache.list.length || Date.now() - cache.at > 3600e3) {
    try {
      const d = await request(`${BASE}/models?pageSize=200`, { headers: headers() });
      const ver = (n) => parseFloat(n.match(/gemini-([\d.]+)-flash/)[1]);
      const list = (d.models || [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent') && /^models\/gemini-[\d.]+-flash$/.test(m.name))
        .map((m) => m.name.replace('models/', '')).sort((a, b) => ver(b) - ver(a));
      cache = { at: Date.now(), list: list.length ? [...list, 'gemini-flash-latest'] : FALLBACK };
    } catch (e) {
      if (e.status === 400 || e.status === 403) throw e; // bad key: say so
      cache = { at: Date.now() - 3000e3, list: FALLBACK };
    }
  }
  return [...new Set([...pinned, ...cache.list])];
}

export async function ai(run) {
  let last;
  for (const name of (await candidateModels()).slice(0, 4)) {
    try { return await run(name); }
    catch (e) { last = e; if (!(e.status === 404 || /not found|no longer|deprecat|not supported|shut/i.test(e.message))) break; }
  }
  throw last;
}

export async function generateJson(parts) {
  return ai(async (m) => {
    const d = await gemini(m, { contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json' } });
    const raw = textOf(d).replace(/^```json\s*|```$/g, '');
    try { return JSON.parse(raw); } catch { throw new Error('Gemini returned something that is not JSON'); }
  });
}

// Reads a receipt photo. The model only extracts; the caller validates and the user confirms before anything is saved.
export function readReceipt(base64, mimeType) {
  return generateJson([
    { inline_data: { mime_type: mimeType, data: base64 } },
    { text: 'This is a photo of a shop or restaurant receipt or a payment screenshot. Return JSON only: {"merchant": string, "total": number, "date": "YYYY-MM-DD" or null, "currency": string}. "total" is the final amount paid as a plain number. If it is not a receipt, return {"merchant": null, "total": null, "date": null, "currency": null}.' },
  ]);
}

export const generateText = (prompt) => ai(async (m) => textOf(await gemini(m, { contents: [{ role: 'user', parts: [{ text: prompt }] }] })));

// Function-calling loop. The model's own turn is pushed back untouched (keeps thought signatures intact).
export function chatWithTools({ system, contents, declarations, runTool }) {
  return ai(async (m) => {
    const convo = [...contents];
    for (let i = 0; i < 5; i++) {
      const d = await gemini(m, { systemInstruction: { parts: [{ text: system }] }, contents: convo, ...(declarations?.length ? { tools: [{ functionDeclarations: declarations }] } : {}) });
      const content = d.candidates?.[0]?.content;
      if (!content) throw new Error(d.promptFeedback?.blockReason ? `Blocked: ${d.promptFeedback.blockReason}` : 'Empty response from Gemini');
      const calls = (content.parts || []).filter((p) => p.functionCall);
      if (!calls.length) return textOf(d) || 'Sorry, I could not find an answer.';
      convo.push(content);
      convo.push({ role: 'user', parts: await Promise.all(calls.map(async (c) => ({ functionResponse: { name: c.functionCall.name, response: { result: await runTool(c.functionCall.name, c.functionCall.args || {}) } } }))) });
    }
    throw new Error('Too many tool calls');
  });
}
