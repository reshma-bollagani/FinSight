# FinSight – AI Personal Finance Manager with Verified Insights

FinSight is a full-stack web application that lets users record income and expenses, set budgets and savings goals, and ask an AI assistant questions about their own money.

Every total, forecast and budget status is calculated by the backend code. The AI (Google Gemini) only puts those results into plain language, and each figure in its reply is checked against the user's own data before it is shown. If a number doesn't match, the answer is retried or replaced with the computed one.

**What it does**
- Tracks income and expenses, with auto-categorisation, quick add ("Swiggy 450 yesterday") and receipt scanning
- Sets budgets and savings goals, and forecasts cash flow for the next 30, 60 and 90 days
- Flags unusual spending, detects subscriptions and recurring payments, and answers "can I afford this?"
- Supports shared household budgets, PDF reports, CSV import and export, and budget alerts

The application uses a React frontend, a Java Spring Boot backend, MySQL and Google Gemini to provide spending tracking, planning tools and trustworthy financial insights.

---

## The Idea

Most "AI finance" apps let a chatbot guess at numbers, and a wrong rupee amount is worse than no answer. FinSight is built around one rule:

| Who | Responsibility |
|---|---|
| **Code** | Computes every total, percentage, forecast, budget status and verdict |
| **AI (Gemini)** | Only explains the computed result in plain language |
| **Claim verifier** | Checks every rupee and percentage in the AI reply against the user's data (within 1%) |

If a figure does not match, a chat reply is retried once and then shown with a warning. Insight, review and explanation text that fails is replaced by the computed version. If Gemini is unavailable, everything still works with plain computed answers.

---

## Features

**Core money tracking**
- Transactions with categories, search and filters
- CSV import (skips duplicates) and export, plus PDF reports
- Budgets per category with alerts at 80% and 100%
- Savings goals and recurring payments
- Spending calendar heatmap and analytics

**Quick entry**
- Type a line such as `Swiggy 450 yesterday, rent 15k on 5th` and confirm
- Photograph a receipt (Gemini reads it, the user confirms before saving)
- Auto-categorization that learns from corrections

**Planning and trust features**
- **Can I afford it?** Balance minus bills due in 30 days minus goal savings, compared with a safety buffer. Verdict: safe, tight or not affordable
- **30/60/90-day cash-flow forecast** with a likely range
- **Unusual spending detection** (large, duplicate, new big merchant, category spike) with a review lifecycle: new, reviewed, confirmed, dismissed
- **Subscription detection** from transaction history
- **Essential categories** (Rent, Bills, Health by default) that advice never suggests cutting
- **Monthly review** with computed highlights and a verified summary
- AI assistant with 7 data tools, AI insights and a "Why did this change?" panel

**Accounts and sharing**
- Verified sign-up and login by email OTP, mobile OTP, Google or password
- Households with shared budgets (only transactions marked "share" are visible)
- Installable phone app (PWA) with push notifications and email alerts

---

## Screenshots

**Home**: this month's forecast, what is left to spend, and AI insights.

![Home dashboard](docs/screenshots/01-home.png)

**Transactions**: quick add in plain words, receipt scan, automatic categories and search.

![Transactions](docs/screenshots/02-transactions.png)

**Analytics**: savings rate, this month against last month, and spending by weekday.

![Analytics](docs/screenshots/03-analytics.png)

**Assistant**: answers use the user's own figures, and every number is checked against the data.

![AI assistant](docs/screenshots/04-assistant.png)

---

## Technology Stack

| Category | Technology |
|---|---|
| Frontend | JavaScript (JSX), React 18, Vite, Tailwind CSS, Chart.js, React Router |
| Backend language | Java 21 |
| Backend framework | Spring Boot 3.3 (Spring Web, Spring Security, Spring Data JPA) |
| Database | MySQL 8 |
| ORM and migrations | Hibernate (JPA) and Flyway |
| Validation | Jakarta Bean Validation |
| AI | Google Gemini (REST, function calling) |
| Authentication | JWT (jjwt) access tokens, rotating refresh tokens, OTP (SMTP email), Google sign-in, BCrypt |
| Notifications | Web Push (VAPID), email (SMTP) |
| Testing | JUnit 5, Spring Boot Test, MockMvc, H2 (server) · Vitest, Testing Library (client) |
| Deployment | Docker Compose (database, Spring Boot server, client, backups) |

---

## System Architecture

```mermaid
flowchart LR
    U[User browser / installed app] -->|HTTPS| C[React client<br/>Vite build]
    C -->|REST /api| S[Spring Boot server]

    subgraph Server
        R[Controllers<br/>validate + respond] --> SV[Services<br/>business logic]
        SV --> L[Repositories<br/>Spring Data JPA]
        MW[Security filter<br/>JWT, errors] --> R
    end

    S --> MW
    L -->|Hibernate| DB[(MySQL)]
    SV -->|prompt with computed facts| G[Gemini API]
    G -->|reworded text| V{Claim verifier}
    V -->|figures match| SV
    V -->|mismatch| F[Retry or fall back to computed text]
    SV --> M[Email / SMS / Push]
```

### Project Structure

```
FinSight/
│
├── backend/                         Spring Boot API (Java 21, Maven)
│   ├── src/main/java/com/finsight/
│   │   ├── web/                     REST controllers: HTTP in, HTTP out
│   │   ├── service/                 business logic (accounts, OTP, planner, anomalies, chat, reports, jobs)
│   │   ├── logic/                   pure maths: forecast, verifier, anomaly rules (no Spring, no database)
│   │   ├── ai/                      Gemini client over REST
│   │   ├── repo/                    Spring Data JPA repositories
│   │   ├── domain/                  JPA entities (User, Transaction, Budget, ...)
│   │   ├── dto/                     request and response shapes, with validation rules
│   │   ├── security/                JWT service and request filter
│   │   ├── config/                  security setup, typed settings
│   │   └── common/                  error handling, date and money helpers
│   ├── src/main/resources/
│   │   ├── application.yml          settings (read from environment variables)
│   │   └── db/migration/            Flyway migrations V1..V3
│   ├── src/test/                    JUnit and MockMvc tests
│   └── Dockerfile                   builds the jar inside Docker, then runs it
│
├── client/                          React app (Vite, Tailwind)
├── docker-compose.yml               db, Spring Boot server, client, backup
├── .env.example
└── README.md
```

---

## Installation and Setup

### Prerequisites
- Docker Desktop
- Git

### 1. Clone the repository
```bash
git clone https://github.com/reshma-bollagani/FinSight.git
cd FinSight
```

### 2. Create the environment file
Windows: `copy .env.example .env` · macOS/Linux: `cp .env.example .env`

Open `.env` and set at least:

| Variable | Purpose |
|---|---|
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Two different random strings, 32+ characters |
| `GEMINI_API_KEY` | AI features (optional: without it you still get computed answers) |

Never commit `.env`: it is already in `.gitignore`. Optional features (email, SMS, Google sign-in, push notifications) are switched on by adding their keys from `.env.example`.

### 3. Start the application
```bash
docker compose up -d --build
```

### 4. Open it
- App: http://localhost:8090 (press **Try the demo account** for four months of sample data)

The first build downloads the Java libraries inside Docker, so it takes a few minutes. Upgrading an existing install uses the same command. Flyway adopts the existing tables and keeps your data. **Never run `docker compose down -v`**: it deletes the database.

---

## Backend

Every feature runs on the Spring Boot backend: sign-in (email OTP, mobile OTP, password, Google), transactions, budgets, goals, AI assistant, insights, planner, unusual-spending checks, recurring payments, reports, CSV import/export, households, push notifications, scheduled jobs and rate limiting. The React app talks to it through REST endpoints under `/api`.

---

## REST API Endpoints

The API has 65 endpoints, all served by the Spring Boot backend.

| Group | Endpoints | Description |
|---|---|---|
| Auth | `POST /api/auth/otp/send`, `/otp/verify`, `/login`, `/google`, `/refresh`, `/logout`, `/forgot`, `/reset` | Verified sign-in and session handling |
| Profile | `GET /api/me`, `PATCH /api/me` | Current user and name |
| Transactions | `GET/POST /api/transactions`, `PUT/DELETE /api/transactions/:id` | Record and manage money movements |
| Quick entry | `POST /api/transactions/parse`, `POST /api/transactions/receipt`, `POST /api/import`, `GET /api/export` | Text entry, receipt photo, CSV |
| Budgets and goals | `GET/PUT /api/budgets`, `GET/POST /api/goals`, `POST /api/goals/:id/add` | Limits and savings targets |
| Recurring | `GET/POST /api/recurring`, `GET /api/recurring/detect` | Bills and subscription detection |
| Insights | `GET /api/dashboard`, `/analytics`, `/insights`, `/explain`, `/calendar`, `/reports` | Views and AI-worded summaries |
| Planning | `POST /api/affordability`, `GET /api/forecast/cashflow`, `GET /api/review` | Afford check, forecast, monthly review |
| Unusual spending | `GET /api/anomalies`, `POST /api/anomalies/scan`, `PATCH /api/anomalies/:id` | Findings and review status |
| Assistant | `GET/POST/DELETE /api/chat` | AI chat with data tools |
| Household | `GET/POST /api/household`, `/join`, `/leave`, `PUT /household/budget` | Shared budgets |
| Notifications | `GET /api/push/key`, `POST /push/subscribe`, `/push/test` | Web push |
| System | `GET /health` (server), `POST /api/cron/run`, `GET /api/ai/status` | Status and scheduled jobs |

### Example: add a transaction

`POST /api/transactions`

```json
{
  "type": "expense",
  "amount": 450,
  "description": "Swiggy dinner",
  "date": "2026-12-10",
  "categoryId": 3
}
```

---

## Validation and Security Rules

- All request bodies are validated with Jakarta Bean Validation (and extra checks in the service layer). Invalid data returns HTTP 400 with a clear message.
- The user id always comes from the login token, never from the request or the AI.
- Names must be 2 to 60 characters (letters, spaces, dots, apostrophes, hyphens), checked in the browser and on the server before a code is used.
- OTP codes: 6 digits, stored only as an HMAC hash, valid for 10 minutes, single use (even under concurrent requests), locked after 5 wrong attempts, 30 second resend cooldown, 5 codes per address per hour, plus a per-IP limit.
- No session is issued to an unverified account. There is no password-only signup.
- Refresh tokens rotate and are revoked on logout.
- Logs redact passwords, codes, tokens and keys, mask emails and phone numbers, and never record request bodies.

---

## Insights Engine

| Output | How it is computed |
|---|---|
| Budget status and pace | Spent vs limit, judged by how far through the month it is |
| Forecast | Recurring payments plus everyday spending and income patterns, with a likely range |
| Affordability | Balance − bills due in 30 days − goal savings, compared with a buffer |
| Unusual spending | Statistical comparison with the user's own history per category |
| Subscription detection | Repeated merchants with regular amounts and intervals |
| AI wording | Gemini rewrites the computed facts, then the claim verifier checks them |

It uses statistics and rules on the user's own data. It does not train a machine-learning model, and "unusual" means out of pattern, not proven fraud.

---

## Automated Testing

| Part | Command | Tests |
|---|---|---|
| Backend (Java) | `cd backend && mvn test` | 36 |
| Client | `cd client && npm test` | 32 |

| Test area | Scenarios |
|---|---|
| Authentication | OTP send and verify, wrong codes and attempt countdown, resend throttling, name rules, token refresh and logout revocation |
| Data isolation | One user can never read or change another user's data |
| Money features | Transactions (auto-categorising), budgets, goals, dashboard totals, demo account |
| Planning and AI | Afford check, 30/60/90-day forecast, recurring rules, unusual-spending scan and review, chat history, insights, receipt and quick-add (with a fake AI, so no key is needed) |
| Data and sharing | CSV import (duplicates, bad dates), export (formula-injection guard), PDF report, households, push and cron protection |
| Pure maths | Quick-add parser, claim verifier, recurring dates, affordability, forecast, anomaly and subscription detection, Indian rupee formatting |
| Validation | Names, emails, phone numbers, amounts and dates |
| Client | Login and signup forms, account menu, landing page, amount formatting |

Backend tests start the real Spring application against an in-memory H2 database and call the API through MockMvc, so no MySQL is needed.

---

## Key Design Decisions

1. **Code computes, AI words.** Numbers never come from the model. This is what makes the answers checkable.
2. **Claim verifier.** A cheap, automatic check that catches invented or altered figures.
3. **Spring dependency injection.** Services get their repositories, mail and clock through constructors, so tests can run without real services.
4. **Controller → service → repository.** HTTP, business logic and data access are separate layers.
5. **Flyway migrations.** Schema changes are versioned SQL files applied automatically on startup. Databases created earlier are adopted without losing data.
6. **OTP with hashed codes.** Verified sign-in without storing codes in plain text.
7. **Graceful degradation.** Without Gemini, email, SMS or push keys, the app still runs and says clearly what is off.

More detail in [DECISIONS.md](DECISIONS.md).

---

## Limitations

- Built for demonstration and learning, not as a licensed financial product.
- Amounts are in Indian rupees only.
- Insights are statistical and rule-based, not trained predictions.
- Server times are UTC, so day boundaries can differ slightly from local time.
- Real email, SMS and Google sign-in need the user's own provider keys.
- Not intended for storing real production financial data without a security review.

---

## AI Usage Disclosure

AI tools were used as development assistants during this project.

**Tool used:** Claude (Anthropic).

**Areas where AI assistance was used:**
- Debugging and implementation guidance
- Test-case scaffolding
- Documentation drafting
- UI refinement

**Developer verification:** the application was run locally with Docker, the features were exercised in the browser, and the automated test suites were executed. AI-generated suggestions were reviewed and modified during implementation.

Within the product itself, Gemini is used only to reword numbers that code has already computed.

---

## Future Enhancements

- Multi-currency support
- Bank statement import (PDF and more formats)
- Shared-expense settle-up inside households
- Exportable monthly review as PDF
- Time-zone aware day boundaries
- Improved accessibility and offline editing

---

## Author

**Reshma Bollagani**

GitHub: https://github.com/reshma-bollagani

Developed as a full-stack and applied-AI portfolio project.
