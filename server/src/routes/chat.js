import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errors.js';
import { validate } from '../middleware/validate.js';
import { collectNumbers } from '../lib/verifier.js';
import { buildSnapshot, fallbackAnswer } from '../lib/snapshot.js';
import { verifyText } from '../lib/verifier.js';
import { log } from '../lib/logger.js';

const SYSTEM = (snapText) => `You are FinSight, a personal finance assistant for an Indian user (currency ₹).
RULES:
- A fresh SNAPSHOT of the user's real data is given below on every message. Base every answer on it, quote exact numbers, and never invent any.
- Judge spending by pace: compare with how far through the month we are (day X of Y) and with last month by the SAME day. Never compare a part-month with a full month.
- For questions like "am I overspending?": give a direct answer first using the computed VERDICT, then 2-3 supporting numbers, then 1-2 specific actions (include the daily allowance when a budget exists).
- For questions about a specific purchase, merchant or period ("my biggest Swiggy order", "what did I spend on cabs in September"), call search_transactions. For goals call get_goals; for subscriptions and repeating payments call get_recurring.
- If data is missing (no budget, few transactions), say so and say what to add.
- Be concise (under 150 words), plain text, short bullets allowed. Information only, not financial advice.

SNAPSHOT
${snapText}`;

const KEY_ERR = /API key|API_KEY|40[13]|PERMISSION/i, QUOTA_ERR = /429|quota|RESOURCE_EXHAUSTED/i;

export function chatRoutes({ prisma, limiters, ai, chatTools }) {
  const r = Router();
  const h = asyncHandler;

  r.get('/chat', h(async (req, res) => res.json(await prisma.chatMessage.findMany({ where: { userId: req.userId }, orderBy: { createdAt: 'asc' }, take: 50 }))));
  r.delete('/chat', limiters.write, h(async (req, res) => { await prisma.chatMessage.deleteMany({ where: { userId: req.userId } }); res.json({ ok: true }); }));

  r.get('/ai/status', limiters.ai, h(async (req, res) => {
    if (!process.env.GEMINI_API_KEY) return res.json({ ok: false, error: 'GEMINI_API_KEY is not set in your .env file' });
    try { const models = await ai.candidateModels(); const reply = await ai.generateText('Reply with the single word: ready'); res.json({ ok: true, model: models[0], reply: reply.slice(0, 40) }); }
    catch (e) { res.json({ ok: false, error: String(e.message).slice(0, 200) }); }
  }));

  r.post('/chat', limiters.chat, validate({ body: z.object({ message: z.string().trim().min(1).max(500) }) }), h(async (req, res) => {
    const { message } = req.valid.body, userId = req.userId;
    const past = (await prisma.chatMessage.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 12 })).reverse();
    await prisma.chatMessage.create({ data: { userId, role: 'user', content: message } });
    const contents = []; // Gemini needs history to start with a user turn and alternate roles
    for (const m of past) {
      const role = m.role === 'user' ? 'user' : 'model', last = contents[contents.length - 1];
      if (!last && role !== 'user') continue;
      if (last && last.role === role) { last.parts = [{ text: m.content }]; continue; }
      contents.push({ role, parts: [{ text: m.content }] });
    }
    if (contents[contents.length - 1]?.role === 'user') contents.pop();
    contents.push({ role: 'user', parts: [{ text: message }] });

    const snap = await buildSnapshot(prisma, userId); // fresh data on EVERY message
    const toolResults = []; // everything the tools returned is evidence the answer may quote
    const runTool = async (name, args) => {
      if (!chatTools.tools[name]) return { error: 'unknown tool' };
      try { const out = await chatTools.tools[name](userId, args || {}); toolResults.push(out); return out; } catch (e) { log.error('ai.tool_failed', { userId, tool: name, reason: e.message }); return { error: 'tool failed' }; }
    };
    const attempt = (withTools, turns = contents) => ai.chatWithTools({ system: SYSTEM(snap.text), contents: turns, declarations: withTools ? chatTools.declarations : [], runTool });
    const check = (text) => verifyText(text, [...collectNumbers(snap.text, message), ...collectNumbers(toolResults)]);
    let reply, note = '', verification = null;
    try {
      try { reply = await attempt(true); }
      catch (e) { if (KEY_ERR.test(e.message) || QUOTA_ERR.test(e.message)) throw e; reply = await attempt(false); }
      verification = check(reply);
      if (!verification.ok) { // the model stated a figure that is not in the data: ask once for a corrected answer
        const retry = [...contents, { role: 'model', parts: [{ text: reply }] }, { role: 'user', parts: [{ text: `Your answer contained figures that are not in the data: ${verification.unsupported.join(', ')}. Rewrite it using only figures from the snapshot or tool results.` }] }];
        try { const second = await attempt(true, retry), v2 = check(second); if (v2.ok || v2.unsupported.length < verification.unsupported.length) { reply = second; verification = { ...v2, retried: true }; } } catch { /* keep the first answer, flagged below */ }
      }
    } catch (e) {
      log.error('ai.chat_failed', { userId, reason: e.message });
      const m = e.message || '';
      note = !process.env.GEMINI_API_KEY ? 'AI key is not set. Add GEMINI_API_KEY to your .env file.'
        : KEY_ERR.test(m) ? 'Your Gemini API key was rejected. Check GEMINI_API_KEY in .env.'
        : QUOTA_ERR.test(m) ? 'AI quota reached. Try again in a minute.'
        : /timed? ?out|abort/i.test(m) ? 'The AI took too long to answer. Try again.'
        : `AI error: ${m.slice(0, 120)}`;
      reply = `${fallbackAnswer(snap)}\n\n(${note})`;
    }
    await prisma.chatMessage.create({ data: { userId, role: 'assistant', content: reply } });
    res.json({ reply, degraded: !!note, verification });
  }));
  return r;
}
