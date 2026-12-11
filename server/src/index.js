import 'dotenv/config';
import cron from 'node-cron';
import { OAuth2Client } from 'google-auth-library';
import { createApp } from './app.js';
import { createPrisma } from './db.js';
import { checkEnv, otpEchoAllowed } from './config.js';
import { initMonitoring } from './monitoring.js';
import { startScheduler } from './services/jobs.js';
import * as ai from './services/gemini.js';
import * as mail from './services/mail.js';
import { emailProblem } from './services/emailCheck.js';
import { log } from './lib/logger.js';

const { errors, warnings } = checkEnv();
warnings.forEach((w) => log.warn('config.warning', { message: w }));
if (errors.length) { errors.forEach((e) => log.error('config.error', { message: e })); process.exit(1); }

await initMonitoring();
let webpush = null;
try { webpush = (await import('web-push')).default; } catch { /* push is optional */ }
const google = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const prisma = createPrisma();
const { app, jobs } = createApp({
  prisma, ai, mail, emailCheck: emailProblem, webpush,
  verifyGoogle: async (credential) => (await google.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID })).getPayload(),
});

const server = app.listen(process.env.PORT || 4000, () => {
  log.info('server.ready', {
    port: Number(process.env.PORT || 4000), env: process.env.NODE_ENV || 'development', logLevel: process.env.LOG_LEVEL || 'info',
    gemini: process.env.GEMINI_API_KEY ? 'set' : 'MISSING', googleSignIn: process.env.GOOGLE_CLIENT_ID ? 'on' : 'off',
    sms: process.env.TWILIO_VERIFY_SID ? 'twilio' : otpEchoAllowed() ? 'demo' : 'off', push: process.env.VAPID_PUBLIC_KEY ? 'on' : 'off', sentry: process.env.SENTRY_DSN ? 'on' : 'off',
  });
});
if (process.env.DISABLE_SCHEDULER !== 'true') startScheduler(jobs, cron);

const shutdown = (signal) => {
  log.info('server.shutdown', { signal });
  server.close(() => prisma.$disconnect().finally(() => { log.info('server.stopped'); process.exit(0); }));
  setTimeout(() => { log.error('server.shutdown_forced'); process.exit(1); }, 8000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
// Last line of defence: log it, then let the process manager restart us rather than carrying on in an unknown state
process.on('unhandledRejection', (reason) => log.error('process.unhandled_rejection', { reason: reason?.message || String(reason) }));
process.on('uncaughtException', (err) => { log.error('process.uncaught_exception', { message: err.message, stack: (err.stack || '').split('\n').slice(0, 4).join(' | ') }); process.exit(1); });
