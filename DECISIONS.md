# Design decisions

Short notes on the choices that matter, with the trade-off behind each. Useful for code reviews and interviews.

## Money is DECIMAL(12,2), converted to numbers at the edge
`Float` cannot store 0.1 exactly, so sums drift. MySQL `DECIMAL` is exact. Prisma returns `Decimal` objects, which are awkward to use everywhere, so `db.js` converts them to plain numbers in one place and `round2()` is applied when summing. Amounts are rounded to paise on input. Trade-off: JS numbers are fine for ₹ amounts below 10^9 with 2 decimals, so no decimal library is needed.

## Tracked migrations instead of `db push`
`db push` compares and rewrites; it can drop columns without a record. `migrate deploy` only applies reviewed SQL files. The container start script refuses to boot if a migration fails, so nothing is changed silently. `push` modes remain for throwaway local databases.

## The AI never computes and never chooses whose data
Numbers (pace, verdict, daily allowance, change drivers) come from pure, unit-tested functions. Gemini receives a fresh snapshot on every question and only writes sentences. Tools take `userId` from the login token, not from model arguments, and a test proves one user's question cannot see another's rows. If Gemini fails, a rule-based answer is returned, so the feature degrades instead of breaking.

## Gemini calls have a timeout and retries
Every request has a 20 second abort. 429, 5xx, network errors and timeouts are retried twice with backoff; bad API keys are not retried. A slow model can no longer hang the chat. Models are discovered at runtime because Google retires model names (it already retired one this project used).

## Refresh tokens are stored as SHA-256, not bcrypt
bcrypt only reads the first 72 bytes, and every JWT starts with the same header, so two different refresh tokens compared as equal. The tests caught this. Refresh tokens are high-entropy random-ish strings, so a fast hash is correct; each also carries a unique id so rotation really invalidates the old one.

## Jobs are idempotent and catch up
Free hosts sleep. Recurring payments store `nextRun` and create every missed occurrence in one database transaction with the `nextRun` update, so a crash cannot duplicate a payment. The weekly summary stores `lastWeeklySent` and sends when the most recent Monday 03:00 UTC is newer than that, so a late wake-up still sends it exactly once. The scheduler runs every 30 minutes and on boot, and `POST /api/cron/run` lets an external pinger drive it.

## Rate limits and validation everywhere
A global limiter sits before body parsing. Auth, OTP, password reset, writes, AI and heavy endpoints have stricter per-user or per-IP limits. Every route validates params, query and body with Zod; ids must be positive integers, lists are capped, dates are range-checked, and categories are checked for ownership before use. CSV export prefixes cells starting with `= + - @` so they cannot run as spreadsheet formulas.

## Password reset does not reveal who has an account
`/auth/forgot` returns the same response for unknown emails. Reset links are random, stored hashed, valid for 30 minutes, single-use, and revoke existing sessions.

## On-screen OTP can never run in production
`OTP_DEV_ECHO` is ignored when `NODE_ENV=production`; without Twilio the endpoint returns an error instead. The server also refuses to start in production with weak secrets.

## One OTP service for email and phone, with the rules in one place
`services/otp.js` owns generation, hashing, expiry, attempts, cooldown and the hourly cap for both channels, so the rules cannot drift between them. Codes are HMAC-SHA256 over channel, address and code with a server secret, so a database leak alone does not reveal them. A used code is invalidated rather than deleted, because the same row holds the cooldown and hourly counters; deleting it would let a send, verify, send loop skip both. Twilio Verify holds the code itself in SMS mode and we keep only the counters. Whether an account exists is revealed only after the code is proven, never when a code is requested.

## Verified means verified on the server
`issueSession` refuses unverified accounts, so every sign-in path (password, Google, OTP, refresh) passes the same gate. The old password signup created accounts as verified with no proof, so it was removed, not patched. Accounts created that way before this change are treated as verified (there is no way to prove otherwise) and can re-verify by logging in with a code.

## Logs are an interface, so they are tested
The logger redacts by key name, masks contact details and never takes a request body. Tests run a full signup and login and assert that the code, tokens, password and raw email never appear in the output. Logs are opt-in noise under Jest and on by default elsewhere.

## Households share the minimum
Members see shared budgets and only the transactions each person marks shared. Everything else stays private, and leaving removes access immediately.

## Quick add and receipts propose, the user confirms
The sentence parser is plain code (no AI cost, deterministic, unit-tested). Receipt photos go to Gemini vision, the result is validated (positive amount, sane date), and the user edits and confirms before anything is saved.

## The AI's numbers are checked, not trusted
The code already computes every figure, but a model can still misquote one. `lib/verifier.js` extracts the figures from a reply (rupee amounts, percentages, k/lakh forms, Indian grouping, bare numbers of 100 or more) and requires each to match the snapshot, the user's message or a tool result within 1%. Dates, years, "N days" and small numbers are ignored on purpose, since they are not money claims. Chat gets one corrective retry, then the reply is shown flagged rather than hidden. Narratives that fail are discarded. A verifier can only prove that a number exists in the data, not that the sentence around it is right.

## Anomalies are rules with a lifecycle
Four plain rules (large vs category mean, duplicates within 72h, new big merchant, category spike) instead of a model, so every finding can explain itself. Findings are unique per (user, key), so rescans and cron runs cannot duplicate them and a dismissed finding stays dismissed. One large purchase can legitimately raise both a "large" and a "spike" finding.

## Affordability and forecast are estimates, and say so
If the user does not enter a balance it is estimated from all recorded income minus spending, and the answer is flagged. The forecast schedules recurring rules explicitly and models the rest as average daily spend and income, with a band of weekly standard deviation scaled by the square root of time. With under 3 weeks of history it warns that it is rough.

## Essential categories
`Category.essential` lets a user protect Rent, Bills or Health. Insights, the assistant's snapshot and the monthly review never suggest cutting them and suggest raising the budget instead.

## Testing strategy
Pure logic has unit tests. The API has Supertest tests that run the real Express app against an in-memory Prisma stand-in, so they need no database or network and run in about 10 seconds. What they cannot prove (real MySQL behaviour, the migration SQL, Gemini, push services) is exercised by running the Docker stack.

## Known limits
- Migration 2 SQL was written by hand and checked by the test suite only through the in-memory stand-in. Run it against real MySQL before relying on it.
- Email OTP delivery was verified against an in-memory mailer, and SMS against a stubbed Twilio. Real SMTP and Twilio accounts have not been exercised from here.
- Subscription detection needs 3 occurrences with regular gaps, so a new subscription is found only after its third charge.
- Dates are stored as UTC days, so month boundaries follow UTC rather than IST.
- Push needs HTTPS (or localhost) and, on iPhone, the app added to the Home Screen.
- The in-memory insights cache is per server process.
