import { log } from './lib/logger.js';
// Optional Sentry. Nothing happens unless SENTRY_DSN is set, and a missing package never breaks the server.
let sentry = null;
export async function initMonitoring() {
  if (!process.env.SENTRY_DSN) return false;
  try {
    sentry = await import('@sentry/node');
    sentry.init({ dsn: process.env.SENTRY_DSN, environment: process.env.NODE_ENV || 'development', tracesSampleRate: 0 });
    return true;
  } catch (e) { log.error('sentry.start_failed', { reason: e.message }); return false; }
}
export function captureError(err, extra) {
  try { sentry?.captureException(err, { extra }); } catch { /* never let monitoring break a request */ }
}
