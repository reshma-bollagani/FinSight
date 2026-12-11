import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errors.js';
import { validate, idParam, monthStr, money } from '../middleware/validate.js';

export function budgetRoutes({ prisma, limiters, spend }) {
  const r = Router();
  const h = asyncHandler;

  r.get('/categories', h(async (req, res) => res.json(await prisma.category.findMany({ where: { userId: req.userId } }))));
  r.post('/categories', limiters.write, validate({ body: z.object({ name: z.string().trim().min(1).max(30), color: z.string().regex(/^#[0-9a-fA-F]{6}$/), icon: z.string().min(1).max(8) }) }), h(async (req, res) => {
    res.json(await prisma.category.create({ data: { ...req.valid.body, userId: req.userId } })); // duplicate name -> 409 via error handler
  }));

  // Mark a category as essential: advice and reviews will never suggest cutting it
  r.patch('/categories/:id', limiters.write, validate({ params: idParam, body: z.object({ essential: z.boolean() }) }), h(async (req, res) => {
    const { count } = await prisma.category.updateMany({ where: { id: req.valid.params.id, userId: req.userId }, data: { essential: req.valid.body.essential } });
    if (!count) throw new HttpError(404, 'Not found');
    res.json(await prisma.category.findFirst({ where: { id: req.valid.params.id, userId: req.userId } }));
  }));

  r.get('/budgets', validate({ query: z.object({ month: monthStr.optional() }) }), h(async (req, res) => res.json(await spend.budgetStatus(req.userId, req.valid.query.month))));
  r.put('/budgets', limiters.write, validate({ body: z.object({ categoryId: z.number().int().positive(), amount: money }) }), h(async (req, res) => {
    const d = req.valid.body;
    if (!(await prisma.category.findFirst({ where: { id: d.categoryId, userId: req.userId } }))) throw new HttpError(400, 'Unknown category');
    res.json(await prisma.budget.upsert({ where: { userId_categoryId: { userId: req.userId, categoryId: d.categoryId } }, update: { amount: d.amount }, create: { ...d, userId: req.userId } }));
  }));
  r.delete('/budgets/:id', limiters.write, validate({ params: idParam }), h(async (req, res) => {
    await prisma.budget.deleteMany({ where: { categoryId: req.valid.params.id, userId: req.userId } });
    res.json({ ok: true });
  }));
  return r;
}
