import { z } from 'zod';
import { captureError } from '../monitoring.js';
import { log } from '../lib/logger.js';

export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } // `extra` adds fields such as retryAfter to the JSON body
}
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const notFound = (req, res) => res.status(404).json({ error: 'Not found' });

export function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  if (err instanceof z.ZodError) return res.status(400).json({ error: err.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join(', ') });
  if (err instanceof HttpError) {
    if (err.status >= 500) log.error('http.error', { status: err.status, path: req.path, message: err.message });
    return res.status(err.status).json({ error: err.message, ...err.extra });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That upload is too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.code === 'P2002') return res.status(409).json({ error: 'That already exists' });
  if (err.code === 'P2025') return res.status(404).json({ error: 'Not found' });
  if (/^Prisma/.test(err.name || '')) log.error('db.error', { dbCode: err.code, path: req.path, message: String(err.message).split('\n').pop().slice(0, 200) });
  captureError(err, { path: req.path, method: req.method });
  log.error('unhandled.exception', { method: req.method, path: req.path, requestId: req.id, name: err.name, message: err.message, stack: (err.stack || '').split('\n').slice(0, 4).join(' | ') });
  res.status(500).json({ error: 'Something went wrong' });
}
