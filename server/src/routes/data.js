import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../middleware/errors.js';
import { validate, monthStr, money } from '../middleware/validate.js';
import { rowHash, monthRange } from '../lib/finance.js';
import { periodRange, reportData, buildPdf } from '../services/pdf.js';
import { log } from '../lib/logger.js';

// A cell starting with = + - @ can run as a formula in Excel, so it is prefixed with an apostrophe
const cell = (v) => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };

const importBody = z.object({
  rows: z.array(z.object({
    date: z.string().max(40), description: z.string().trim().min(1).max(200), amount: money, type: z.enum(['income', 'expense']),
  })).min(1).max(2000),
});

export function dataRoutes({ prisma, limiters, spend, categorize, notifier }) {
  const r = Router();
  const h = asyncHandler;

  r.get('/export', limiters.heavy, validate({ query: z.object({ month: monthStr.optional() }) }), h(async (req, res) => {
    const range = monthRange(req.valid.query.month);
    const txs = await prisma.transaction.findMany({ where: { userId: req.userId, date: { gte: range.gte, lt: range.lt } }, include: { category: true }, orderBy: { date: 'asc' } });
    res.type('text/csv').send(['Date,Description,Category,Type,Amount', ...txs.map((t) => [t.date.toISOString().slice(0, 10), cell(t.description), cell(t.category.name), t.type, t.amount].join(','))].join('\n'));
  }));

  r.post('/import', limiters.heavy, validate({ body: importBody }), h(async (req, res) => {
    const { rows } = req.valid.body, userId = req.userId;
    const hashes = rows.map((x) => rowHash(userId, x));
    const existing = new Set((await prisma.transaction.findMany({ where: { userId, hash: { in: hashes } }, select: { hash: true } })).map((t) => t.hash));
    const seen = new Set(), data = [];
    let duplicates = 0, invalid = 0;
    for (let i = 0; i < rows.length; i++) {
      const x = rows[i], hash = hashes[i], date = new Date(x.date);
      if (isNaN(date) || date.getUTCFullYear() < 2000 || date.getUTCFullYear() > 2100) { invalid++; continue; }
      if (existing.has(hash) || seen.has(hash)) { duplicates++; continue; }
      seen.add(hash);
      const { categoryId } = await categorize(userId, x.description, false); // rules + keywords only: no AI call per row
      data.push({ userId, categoryId, type: x.type, amount: x.amount, description: x.description.slice(0, 120), date, hash });
    }
    if (data.length) await prisma.transaction.createMany({ data });
    notifier.checkAlerts(userId).catch((e) => log.error('job.alert_failed', { userId, reason: e.message }));
    res.json({ imported: data.length, duplicates, invalid });
  }));

  r.get('/reports', limiters.heavy, validate({ query: z.object({ period: z.enum(['week', 'lastweek', 'month', 'lastmonth', 'quarter', 'year', 'custom']).default('month'), from: z.string().max(20).optional(), to: z.string().max(20).optional(), format: z.enum(['json', 'pdf']).default('json') }) }), h(async (req, res) => {
    const { period, from, to, format } = req.valid.query;
    const range = periodRange(period, from, to);
    if (!range) throw new HttpError(400, 'Invalid date range');
    const data = await reportData(prisma, req.userId, range);
    if (format === 'pdf') {
      const user = await prisma.user.findUnique({ where: { id: req.userId } });
      const budgets = period === 'month' ? await spend.budgetStatus(req.userId) : [];
      res.type('application/pdf').set('Content-Disposition', `attachment; filename="finsight-${period}-report.pdf"`);
      return buildPdf(res, user, range, { ...data, budgets });
    }
    const { txs, ...summary } = data;
    res.json({ label: range.label, count: txs.length, ...summary });
  }));
  return r;
}
