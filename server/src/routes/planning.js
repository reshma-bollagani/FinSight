import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errors.js';
import { validate, idParam, money } from '../middleware/validate.js';
import { goalPlan } from '../lib/finance.js';

const recurringBody = z.object({
  type: z.enum(['income', 'expense']), amount: money, description: z.string().trim().min(1).max(120),
  categoryId: z.number().int().positive(), frequency: z.enum(['weekly', 'monthly']), nextRun: z.coerce.date(),
});
const goalBody = z.object({ name: z.string().trim().min(1).max(60), target: money, deadline: z.coerce.date() });

export function planningRoutes({ prisma, limiters }) {
  const r = Router();
  const h = asyncHandler;

  r.get('/recurring', h(async (req, res) => res.json(await prisma.recurringRule.findMany({ where: { userId: req.userId }, include: { category: true } }))));
  r.post('/recurring', limiters.write, validate({ body: recurringBody }), h(async (req, res) => {
    const d = req.valid.body;
    if (!(await prisma.category.findFirst({ where: { id: d.categoryId, userId: req.userId } }))) throw new HttpError(400, 'Unknown category');
    res.json(await prisma.recurringRule.create({ data: { ...d, dayOfMonth: d.nextRun.getUTCDate(), userId: req.userId } }));
  }));
  r.patch('/recurring/:id/toggle', limiters.write, validate({ params: idParam }), h(async (req, res) => {
    const rule = await prisma.recurringRule.findFirst({ where: { id: req.valid.params.id, userId: req.userId } });
    if (!rule) throw new HttpError(404, 'Not found');
    res.json(await prisma.recurringRule.update({ where: { id: rule.id }, data: { active: !rule.active } }));
  }));
  r.delete('/recurring/:id', limiters.write, validate({ params: idParam }), h(async (req, res) => {
    await prisma.recurringRule.deleteMany({ where: { id: req.valid.params.id, userId: req.userId } });
    res.json({ ok: true });
  }));

  r.get('/goals', h(async (req, res) => {
    const goals = await prisma.goal.findMany({ where: { userId: req.userId }, orderBy: { deadline: 'asc' } });
    res.json(goals.map((g) => ({ ...g, ...goalPlan(g.target, g.saved, g.deadline) })));
  }));
  r.post('/goals', limiters.write, validate({ body: goalBody }), h(async (req, res) => res.json(await prisma.goal.create({ data: { ...req.valid.body, userId: req.userId } }))));
  r.post('/goals/:id/add', limiters.write, validate({ params: idParam, body: z.object({ amount: money }) }), h(async (req, res) => {
    const { count } = await prisma.goal.updateMany({ where: { id: req.valid.params.id, userId: req.userId }, data: { saved: { increment: req.valid.body.amount } } });
    if (!count) throw new HttpError(404, 'Not found');
    res.json({ ok: true });
  }));
  r.delete('/goals/:id', limiters.write, validate({ params: idParam }), h(async (req, res) => {
    await prisma.goal.deleteMany({ where: { id: req.valid.params.id, userId: req.userId } });
    res.json({ ok: true });
  }));
  return r;
}
