import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errors.js';
import { validate, idParam, monthStr, money } from '../middleware/validate.js';
import { verifyText } from '../lib/verifier.js';
import { ANOMALY_STATUSES } from '../services/anomalies.js';
import { log } from '../lib/logger.js';

const optionalMoney = z.coerce.number().positive().max(1e9).optional();

export function plannerRoutes({ prisma, limiters, planner, anomalies, ai }) {
  const r = Router();
  const h = asyncHandler;

  // Can I afford it? Computed from balance, upcoming bills, goal savings and a safety buffer.
  r.post('/affordability', limiters.heavy, validate({ body: z.object({ amount: money, balance: optionalMoney, buffer: optionalMoney }) }), h(async (req, res) => {
    const { amount, balance, buffer } = req.valid.body;
    res.json(await planner.affordability(req.userId, { amount, balance: balance ?? null, buffer: buffer ?? null }));
  }));

  // 30 / 60 / 90 day balance outlook with a best-case / worst-case band
  r.get('/forecast/cashflow', limiters.heavy, validate({ query: z.object({ balance: optionalMoney }) }), h(async (req, res) => {
    res.json(await planner.cashflow(req.userId, { balance: req.valid.query.balance ?? null }));
  }));

  // Subscriptions and bills found in history that the user is not tracking yet
  r.get('/recurring/detect', h(async (req, res) => res.json(await planner.detected(req.userId))));

  r.post('/anomalies/scan', limiters.heavy, h(async (req, res) => { const { created, total } = await anomalies.scan(req.userId); res.json({ created, total }); }));
  r.get('/anomalies', validate({ query: z.object({ status: z.enum(ANOMALY_STATUSES).optional() }) }), h(async (req, res) => res.json(await anomalies.list(req.userId, req.valid.query.status))));
  r.patch('/anomalies/:id', limiters.write, validate({ params: idParam, body: z.object({ status: z.enum(ANOMALY_STATUSES) }) }), h(async (req, res) => {
    if (!(await anomalies.review(req.userId, req.valid.params.id, req.valid.body.status))) throw new HttpError(404, 'Not found');
    res.json({ ok: true });
  }));

  // Month in review: computed facts, plus an AI paragraph that is thrown away if it changes any number
  r.get('/review', limiters.ai, validate({ query: z.object({ month: monthStr.optional() }) }), h(async (req, res) => {
    const ym = req.valid.query.month || new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1)).toISOString().slice(0, 7); // default: last full month
    const facts = await planner.review(req.userId, ym);
    let narrative = null;
    if (facts.income || facts.spending) {
      try {
        const essentials = facts.shifts.filter((s) => s.essential).map((s) => s.category);
        narrative = await ai.generateText(`Write a friendly 3-sentence review of this month for an Indian user (currency ₹). Use ONLY these facts, change no numbers, plain text.${essentials.length ? ` Never suggest cutting: ${essentials.join(', ')}.` : ''}\nFACTS: ${JSON.stringify(facts)}`);
        if (!verifyText(narrative, facts).ok) { log.warn('ai.unverified', { feature: 'review' }); narrative = null; }
      } catch (e) { log.warn('ai.fallback', { feature: 'review', reason: e.message }); }
    }
    res.json({ ...facts, narrative, verified: !!narrative });
  }));
  return r;
}
