import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createLimiters } from './middleware/limits.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { requestLogger } from './middleware/requestLog.js';
import { log } from './lib/logger.js';
import { createSpend } from './services/spend.js';
import { createCategorizer } from './services/categorize.js';
import { createPush } from './services/push.js';
import { createNotifier } from './services/notify.js';
import { createJobs } from './services/jobs.js';
import { createInsights } from './services/insights.js';
import { createChatTools } from './services/chatTools.js';
import { createHousehold } from './services/household.js';
import { createDemo } from './services/demoSeed.js';
import { createSms } from './services/sms.js';
import { createOtp } from './services/otp.js';
import { createPlanner } from './services/planner.js';
import { createAnomalies } from './services/anomalies.js';
import { plannerRoutes } from './routes/planner.js';
import { authRoutes } from './routes/auth.js';
import { transactionRoutes } from './routes/transactions.js';
import { budgetRoutes } from './routes/budgets.js';
import { insightRoutes } from './routes/insights.js';
import { chatRoutes } from './routes/chat.js';
import { planningRoutes } from './routes/planning.js';
import { dataRoutes } from './routes/data.js';
import { socialRoutes, cronRoutes } from './routes/social.js';

// Everything the app needs is passed in, so tests can run the real routes against a fake database and a fake AI.
export function createApp({ prisma, ai, mail, emailCheck, verifyGoogle, webpush = null, limiterScale = 1, limiterOverrides = {}, now = () => new Date() }) {
  const limiters = createLimiters({ scale: limiterScale, overrides: limiterOverrides });
  const spend = createSpend(prisma);
  const categorize = createCategorizer({ prisma, ai });
  const push = createPush({ prisma, webpush });
  const notifier = createNotifier({ prisma, spend, mail, push });
  const jobs = createJobs({ prisma, notifier, now });
  const insights = createInsights({ prisma, spend, ai });
  const planner = createPlanner({ prisma, now });
  const anomalies = createAnomalies({ prisma, notifier, now });
  const chatTools = createChatTools({ prisma, spend, planner, anomalies });
  const household = createHousehold({ prisma });
  const demo = createDemo({ prisma });
  const sms = createSms();
  const otp = createOtp({ prisma, sms, mail, now });

  const app = express();
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1)); // behind nginx/Render/Railway, so rate limits see the real client IP
  app.disable('x-powered-by');
  app.use(requestLogger);
  app.use(helmet());
  app.use(cors({ origin: process.env.CLIENT_URL || true }));
  app.use(limiters.api); // before the body parsers, so oversized or abusive requests are rejected cheaply
  app.get('/health', async (req, res) => {
    try { await prisma.user.count({ take: 1 }); res.json({ ok: true, db: true }); } catch (e) { log.error('db.health_failed', { reason: e.message }); res.status(503).json({ ok: false, db: false }); }
  });
  app.use('/api/transactions/receipt', express.json({ limit: '6mb' })); // photos are bigger than normal requests
  app.use(express.json({ limit: '200kb' }));

  const deps = { prisma, ai, mail, emailCheck, verifyGoogle, limiters, spend, categorize, push, notifier, jobs, insights, chatTools, household, sms, otp, planner, anomalies, demo: () => demo() };
  app.use('/api', authRoutes(deps));
  app.use('/api', cronRoutes(deps));
  app.use('/api', requireAuth); // everything below needs a valid login
  app.use('/api/transactions', transactionRoutes(deps));
  app.use('/api', budgetRoutes(deps));
  app.use('/api', insightRoutes(deps));
  app.use('/api', chatRoutes(deps));
  app.use('/api', planningRoutes(deps));
  app.use('/api', dataRoutes(deps));
  app.use('/api', plannerRoutes(deps));
  app.use('/api', socialRoutes(deps));
  app.use(notFound);
  app.use(errorHandler);
  return { app, jobs, services: deps };
}
