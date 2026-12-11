import crypto from 'crypto';
import { log } from '../lib/logger.js';

// One line per request: id, method, path (no query string, no body), status, duration and user. Bodies and headers are never logged.
export function requestLogger(req, res, next) {
  req.id = crypto.randomUUID().slice(0, 8);
  res.setHeader('X-Request-Id', req.id);
  const t0 = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Math.round(Number(process.hrtime.bigint() - t0) / 1e6);
    const ctx = { id: req.id, method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode, ms, ...(req.userId && { userId: req.userId }) };
    if (res.statusCode >= 500) log.error('http.request', ctx);
    else if (res.statusCode >= 400) log.warn('http.request', ctx);
    else if (ctx.path === '/health') log.debug('http.request', ctx);
    else log.info('http.request', ctx);
  });
  next();
}
