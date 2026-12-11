import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errors.js';
import { validate, idParam, money } from '../middleware/validate.js';
import { parseQuickAdd } from '../lib/quickAdd.js';
import { log } from '../lib/logger.js';

const txBody = z.object({
  type: z.enum(['income', 'expense']), amount: money,
  description: z.string().trim().min(1).max(120), date: z.coerce.date().refine((d) => d.getUTCFullYear() > 1999 && d.getUTCFullYear() < 2100, 'Invalid date'),
  categoryId: z.number().int().positive().optional(), shared: z.boolean().optional(),
});
const listQuery = z.object({
  q: z.string().trim().max(60).optional(), categoryId: z.coerce.number().int().positive().optional(), type: z.enum(['income', 'expense']).optional(),
  from: z.coerce.date().optional(), to: z.coerce.date().optional(), shared: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1), limit: z.coerce.number().int().min(1).max(100).default(15),
});
const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function transactionRoutes({ prisma, limiters, categorize, notifier, ai, anomalies }) {
  const r = Router();
  const h = asyncHandler;
  const ownCategory = async (userId, categoryId) => {
    if (categoryId && !(await prisma.category.findFirst({ where: { id: categoryId, userId } }))) throw new HttpError(400, 'Unknown category');
  };

  r.get('/suggest', validate({ query: z.object({ q: z.string().trim().max(120).default('') }) }), h(async (req, res) => {
    res.json(req.valid.query.q ? await categorize(req.userId, req.valid.query.q) : { categoryId: null, source: 'none' });
  }));

  // Turns "Swiggy 450 yesterday" into a ready-to-confirm transaction. Nothing is saved here.
  r.post('/parse', limiters.heavy, validate({ body: z.object({ text: z.string().trim().min(1).max(200) }) }), h(async (req, res) => {
    const p = parseQuickAdd(req.valid.body.text);
    if (p.error) throw new HttpError(400, p.error);
    const c = await categorize(req.userId, p.description);
    const cat = await prisma.category.findFirst({ where: { id: c.categoryId, userId: req.userId } });
    res.json({ ...p, date: p.date, categoryId: c.categoryId, categoryName: cat?.name, source: c.source });
  }));

  // Receipt photo -> suggested fields. The user confirms before it becomes a transaction.
  r.post('/receipt', limiters.ai, validate({ body: z.object({ image: z.string().min(100).max(8_000_000), mimeType: z.enum(RECEIPT_TYPES) }) }), h(async (req, res) => {
    let out;
    try { out = await ai.readReceipt(req.valid.body.image.replace(/^data:[^,]+,/, ''), req.valid.body.mimeType); }
    catch (e) { log.error('ai.receipt_failed', { userId: req.userId, reason: e.message }); throw new HttpError(502, 'Could not read that receipt. Try a clearer photo, or add it by hand.'); }
    const total = Number(out?.total);
    if (!out?.merchant || !Number.isFinite(total) || total <= 0 || total > 1e7) throw new HttpError(422, 'That does not look like a receipt. Try another photo.');
    const date = out.date && !isNaN(new Date(out.date)) ? new Date(out.date) : new Date();
    const description = String(out.merchant).slice(0, 120);
    const c = await categorize(req.userId, description);
    res.json({ type: 'expense', amount: Math.round(total * 100) / 100, description, date: date.toISOString().slice(0, 10), categoryId: c.categoryId, source: c.source });
  }));

  r.get('/', validate({ query: listQuery }), h(async (req, res) => {
    const { q, categoryId, type, from, to, shared, page, limit } = req.valid.query;
    const where = {
      userId: req.userId,
      ...(q && { description: { contains: q } }), ...(categoryId && { categoryId }), ...(type && { type }), ...(shared && { shared: shared === 'true' }),
      ...((from || to) && { date: { ...(from && { gte: from }), ...(to && { lte: to }) } }),
    };
    const [items, total] = await Promise.all([
      prisma.transaction.findMany({ where, include: { category: true }, orderBy: { date: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.transaction.count({ where }),
    ]);
    res.json({ items, total, pages: Math.ceil(total / limit) });
  }));

  r.post('/', limiters.write, validate({ body: txBody }), h(async (req, res) => {
    const d = req.valid.body;
    await ownCategory(req.userId, d.categoryId);
    const categoryId = d.categoryId ?? (await categorize(req.userId, d.description)).categoryId;
    const tx = await prisma.transaction.create({ data: { ...d, categoryId, userId: req.userId }, include: { category: true } });
    if (tx.type === 'expense') {
      notifier.checkAlerts(req.userId).catch((e) => log.error('job.alert_failed', { userId: req.userId, reason: e.message }));
      anomalies.scanAndNotify(req.userId, tx.id).catch((e) => log.error('anomaly.scan_failed', { userId: req.userId, reason: e.message }));
    }
    res.json(tx);
  }));

  r.put('/:id', limiters.write, validate({ params: idParam, body: txBody }), h(async (req, res) => {
    const d = req.valid.body;
    const old = await prisma.transaction.findFirst({ where: { id: req.valid.params.id, userId: req.userId } });
    if (!old) throw new HttpError(404, 'Not found');
    await ownCategory(req.userId, d.categoryId);
    // Remember the correction: if the user changed the category, learn the first word of the description
    if (d.categoryId && d.categoryId !== old.categoryId) {
      const keyword = d.description.toLowerCase().split(/\s+/)[0].slice(0, 40);
      await prisma.categoryRule.upsert({ where: { userId_keyword: { userId: req.userId, keyword } }, update: { categoryId: d.categoryId }, create: { userId: req.userId, keyword, categoryId: d.categoryId } });
    }
    res.json(await prisma.transaction.update({ where: { id: old.id }, data: d, include: { category: true } }));
  }));

  r.delete('/:id', limiters.write, validate({ params: idParam }), h(async (req, res) => {
    await prisma.transaction.deleteMany({ where: { id: req.valid.params.id, userId: req.userId } });
    await prisma.anomaly.deleteMany({ where: { transactionId: req.valid.params.id, userId: req.userId } });
    res.json({ ok: true });
  }));
  return r;
}
