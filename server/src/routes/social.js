import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { asyncHandler, HttpError } from '../middleware/errors.js';
import { validate, monthStr, money } from '../middleware/validate.js';

export function socialRoutes({ prisma, limiters, push, household, jobs }) {
  const r = Router();
  const h = asyncHandler;

  // ----- Push notifications -----
  r.get('/push/key', (req, res) => res.json({ publicKey: push.publicKey() }));
  r.post('/push/subscribe', limiters.write, validate({ body: z.object({ endpoint: z.string().url().max(2000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) }) }), h(async (req, res) => {
    if (!push.publicKey()) throw new HttpError(503, 'Push notifications are not configured on this server');
    await push.subscribe(req.userId, req.valid.body);
    res.json({ ok: true });
  }));
  r.post('/push/unsubscribe', limiters.write, validate({ body: z.object({ endpoint: z.string().url().max(2000) }) }), h(async (req, res) => { await push.unsubscribe(req.userId, req.valid.body.endpoint); res.json({ ok: true }); }));
  r.post('/push/test', limiters.heavy, h(async (req, res) => {
    const sent = await push.sendToUser(req.userId, { title: 'FinSight', body: 'Notifications are working.', url: '/' });
    if (!sent) throw new HttpError(400, 'No subscribed device found. Enable notifications first.');
    res.json({ sent });
  }));

  // ----- Households (shared budgets) -----
  r.get('/household', validate({ query: z.object({ month: monthStr.optional() }) }), h(async (req, res) => {
    const me = await prisma.user.findUnique({ where: { id: req.userId } });
    res.json(me.householdId ? await household.summary(req.userId, req.valid.query.month) : { household: null });
  }));
  r.post('/household', limiters.write, validate({ body: z.object({ name: z.string().trim().min(2).max(40) }) }), h(async (req, res) => { await household.create(req.userId, req.valid.body.name); res.json(await household.summary(req.userId)); }));
  r.post('/household/join', limiters.auth, validate({ body: z.object({ code: z.string().trim().min(4).max(12) }) }), h(async (req, res) => { await household.join(req.userId, req.valid.body.code); res.json(await household.summary(req.userId)); }));
  r.post('/household/leave', limiters.write, h(async (req, res) => { await household.leave(req.userId); res.json({ ok: true }); }));
  r.put('/household/budget', limiters.write, validate({ body: z.object({ category: z.string().trim().min(1).max(30), amount: money }) }), h(async (req, res) => { await household.setBudget(req.userId, req.valid.body.category, req.valid.body.amount); res.json(await household.summary(req.userId)); }));
  return r;
}

// Free hosts sleep. An external pinger (cron-job.org, GitHub Actions...) calls this so the scheduled jobs still run.
export function cronRoutes({ jobs, limiters }) {
  const r = Router();
  r.post('/cron/run', limiters.heavy, asyncHandler(async (req, res) => {
    const secret = process.env.CRON_SECRET, given = String(req.headers['x-cron-secret'] || '');
    const ok = secret && given.length === secret.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret));
    if (!ok) throw new HttpError(401, 'Unauthorized');
    res.json(await jobs.runAll());
  }));
  return r;
}
