# FinSight: AI Personal Finance Manager

Track spending, set budgets, and ask an AI assistant about your money. The assistant reads your live data on every question, so "am I overspending?" is judged by how far through the month you are, not by raw totals.

**By the numbers:** 65 API endpoints · 14 database tables · 220 automated tests (189 server, 31 client) · verified sign-in by email OTP, mobile OTP or Google · installable as a phone app.

## Sign-in and verification

Nobody gets a session without proving they own the email address or mobile number.

- **Two flows, kept apart.** *Log in* never asks for a name. *Create account* requires a valid name (letters, spaces, dots, apostrophes, hyphens; 2 to 60 characters), checked in the browser and again on the server before the code is used up.
- **Email OTP** over SMTP (set `SMTP_USER` and `SMTP_PASS`). **Mobile OTP** through Twilio Verify (set the three `TWILIO_*` values). Google sign-in is optional.
- **Code rules:** 6 digits, stored only as an HMAC hash, valid for 10 minutes, usable once (even if two requests race), 5 wrong attempts then locked, 30 second resend cooldown, 5 codes per address per hour, plus a per-IP rate limit.
- **Backend gate:** a session is never issued for an unverified account, and there is no password-only signup. The browser cannot mark itself verified.
- **Demo OTP is a separate mode.** With no email or SMS provider and `OTP_DEV_ECHO=true`, the code is shown on the login screen under a "Demo mode" banner. It can never run in production, and without a provider production simply refuses to send.
- Existing password users can still log in (*Use my password instead*), and forgot-password still works.

## Logging and errors

One-line, leveled logs (`LOG_LEVEL=debug|info|warn|error`, `LOG_FORMAT=json` for log shippers). Events cover startup and shutdown, every request (id, method, path, status, time), sign-in successes and failures, OTP sent / verified / failed, AI errors, fallbacks and rejected answers, anomaly findings, scheduled jobs and database failures. Passwords, OTP codes, tokens, API keys and hashes are redacted automatically, emails and phone numbers are masked, and request bodies are never logged. The client only ever sees a generic message for unexpected errors, with an `X-Request-Id` header that matches the server log.

## Trust and planning features

- **Claim verifier.** Every rupee, percentage and large figure in an AI answer is checked against the user's own data (within 1%). A chat reply that fails is retried once, then shown with a warning. Insight, explain and review paragraphs that fail are dropped and the computed text is shown instead.
- **Can I afford it?** Balance minus bills due in 30 days minus goal savings, compared with a safety buffer. Verdict: safe, tight or not affordable.
- **30/60/90-day cash-flow forecast** with a likely range, built from recurring payments plus everyday spending and income patterns.
- **Unusual spending** (large, duplicate, new big merchant, category spike) with a review lifecycle: new, reviewed, confirmed, dismissed. Re-scans never recreate a dismissed finding.
- **Subscription detection** from transaction history, with one-click tracking.
- **Essential categories** (Rent, Bills, Health by default). Advice and reviews never suggest cutting them.
- **Monthly review** with computed highlights and a verified AI summary.

Upgrading an existing database: run `docker compose up -d --build`. Migrations 2 (`anomalies_and_essentials`) and 3 (`otp_codes`) are applied automatically with `DB_MODE=migrate`, so `down -v` is not needed. Migration 3 replaces the short-lived `PhoneOtp` table with `OtpCode`; no user data is touched.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React + Vite PWA<br/>service worker, push]
  end
  UI -- "/api (JWT)" --> NGINX[nginx]
  NGINX --> API
  subgraph Server[Node + Express]
    API[app.js<br/>helmet, CORS, rate limits]
    API --> R[routes/<br/>validate with Zod]
    R --> S[services/<br/>spend, categorize, insights,<br/>chat tools, planner, anomalies, notify]
    S --> L[lib/<br/>pure maths: forecast, pace, verifier,<br/>anomaly rules, recurring detection]
    JOBS[jobs + cron<br/>recurring, weekly summary]
    JOBS --> S
  end
  S -- Prisma --> DB[(MySQL 8<br/>exact DECIMAL money)]
  S -- "REST, timeout + retry" --> G[Gemini]
  S --> MAIL[SMTP]
  S --> PUSH[Web Push]
  S --> SMS[Twilio Verify]
  BK[backup container<br/>mysqldump every 24h] --> DB
  EXT[external pinger] -- "POST /api/cron/run" --> API
```

**The rule that keeps the AI honest:** code computes every number (pace, verdicts, drivers of change, budgets). Gemini only words them, and everything still works with plain-text answers if Gemini is down. The user id always comes from the login token, never from the model.

## Run it (Docker)

```
cp .env.example .env      # set JWT_SECRET, JWT_REFRESH_SECRET, GEMINI_API_KEY
docker compose up --build
```
Open http://localhost:8090 and press **Try the demo account** for a ready-made account with three months of data.

Upgrading from an older FinSight database: it was created with `db push`, which migrations cannot adopt. For local data, run `docker compose down -v` once (this deletes the old local database), then `docker compose up --build`.

## Features

| Area | What it does |
|---|---|
| Accounts | Email + password, Google, mobile OTP, password reset by email link, refresh-token rotation, logout that really revokes |
| Money | Transactions, budgets, goals, recurring payments, CSV import (skips duplicates) and export, PDF reports |
| Quick entry | Type `Swiggy 450 yesterday`, `rent 15k on 5th`, `chai 40` and confirm. Or photograph a receipt (Gemini reads it, you confirm) |
| AI | Assistant with 7 tools (spend, budgets, monthly totals, top expenses, **search individual transactions**, goals, recurring), auto-categorization that learns from your corrections, AI insights, **"Why did this change?"** panel |
| Alerts | Email and push when a budget hits 80% / 100%, weekly "your week in numbers" summary |
| Together | Households with shared budgets. Only transactions you tick "share" are visible to others |
| Views | Spending calendar heatmap, analytics, dark mode |
| Mobile | PWA: install to home screen, offline app shell, push notifications |

## Configuration

| Variable | Purpose |
|---|---|
| `NODE_ENV=production` | Turns the on-screen OTP off, requires 32+ character secrets and `CLIENT_URL` |
| `DB_MODE` | `migrate` (default, safe), `push` / `push-force` for throwaway local DBs, `none` |
| `CRON_SECRET` | Enables `POST /api/cron/run` for an external scheduler (header `x-cron-secret`) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Web push. Generate with `docker compose run --rm server npm run vapid` |
| `SENTRY_DSN` | Error tracking (optional) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | AI. The newest Flash model is discovered automatically unless pinned |
| `GOOGLE_CLIENT_ID`, `TWILIO_*`, `SMTP_*` | Google sign-in, real SMS, real email |
| `DEMO_ENABLED` | Shows the demo-account button |
| `BACKUP_EVERY_HOURS`, `BACKUP_KEEP` | Backup schedule and retention |

Restore a backup: `docker compose exec -T db mysql -uroot -p<password> finsight < backups/<file>.sql`

## Before you make it public

1. `NODE_ENV=production`, strong `JWT_SECRET` / `JWT_REFRESH_SECRET`, `DB_PASSWORD`, `CLIENT_URL=https://...`, `DEMO_ENABLED=false` if you do not want a demo.
2. Real SMS (Twilio Verify) if you keep mobile OTP. Without it the endpoint answers "SMS is not configured" in production.
3. Use a host that stays awake, or point a free pinger (cron-job.org, GitHub Actions) at `POST /api/cron/run` every 30 minutes. Recurring payments and the weekly summary catch up on every run, so a late wake-up never loses them.
4. Serve over HTTPS (needed for the PWA, push and Google sign-in).

## Develop and test

```
cd server && npm install && npm test        # 189 tests, no MySQL or internet needed
cd client && npm install && npm test        # 31 component tests (Vitest + Testing Library)
cd client && npm install && npm run dev
```
API tests run the real routes against an in-memory Prisma stand-in (`server/tests/helpers/fakePrisma.js`), with a fake AI and captured email. Changing the schema: edit `schema.prisma`, run `npx prisma migrate dev --name what_changed`, commit the new folder under `prisma/migrations`.

## Layout

```
server/src/app.js            builds the Express app from injected dependencies (testable)
server/src/routes/           HTTP only: validate, call a service, respond
server/src/services/         business logic and integrations (Gemini, mail, push, SMS, PDF, jobs)
server/src/lib/              pure functions with no I/O: finance maths, snapshot, quick-add parser
server/src/middleware/       auth, validation, rate limits, error handling
server/prisma/migrations/    tracked schema history
client/src/                  React pages, Features.jsx for the newer ones
```

See [DECISIONS.md](DECISIONS.md) for why things are built this way.
