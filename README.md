# oefen

A personal running/cycling training tracker. It syncs your **Garmin Connect** data,
computes training **checkpoints** against your active goal, generates a plain-language
**summary** of each checkpoint with an LLM, and optionally texts it to you.

The name is Dutch for *practice / exercise*.

## How it works

```
   Garmin Connect
        │
        ▼
  ┌──────────┐   daily (09:00 America/New_York)
  │  worker   │  ── EventBridge/CloudWatch Scheduler ──►  Lambda
  └──────────┘
        │  ingests sessions + wellness
        │  runs checkpoint detectors
        ▼
  frozen Checkpoint
        │  async invoke
        ▼
  ┌──────────┐
  │ summary   │  ── Lambda ──►  Mastra Agent (Gemini) ──►  Summary row
  └──────────┘                              │
                                            ▼
                                     Twilio SMS (optional)
```

- **worker** — the daily sync. Pulls running activities and wellness data from Garmin,
  ingests them into the database, and runs checkpoint *detectors* that "freeze" a
  checkpoint when a period closes.
- **summary** — invoked per frozen checkpoint. Loads the checkpoint context and asks an
  LLM (Gemini, via Mastra) to describe the frozen facts in plain language, then persists
  the summary and dispatches it over SMS.
- **web** — a Vite/React UI plus a small Hono API. Deployed to Vercel; the API is
  bundled into the same Vercel deploy.

## Architecture

An [Nx](https://nx.dev) monorepo managed with `pnpm`.

```
apps/
  web/      Vite/React UI + Hono API (Vercel)
  worker/   Daily Garmin-sync Lambda (AWS SAM)
  summary/  Checkpoint summary Lambda (AWS SAM)

libs/
  tracker/core    Goal creation/parsing (set-goal)
  tracker/sync    Garmin sync + checkpoint detectors, freeze, metrics
  summary/core    Summary agent, prompt building, SMS dispatch
  garmin/client   Garmin Connect client + sync helpers
  api/core        Hono API app and routes
  shared/
    database      Prisma client + queries
    types         Shared TS types
    utils         Shared utilities
```

Business logic lives in `libs/` as pure, unit-tested modules; the `apps/` layer is thin
glue (Lambda handlers, HTTP routes, UI).

### API endpoints

The web API (Hono, in `libs/api/core`):

| Method | Path         | Purpose                                            |
| ------ | ------------ | -------------------------------------------------- |
| `GET`  | `/api/user`  | Read the current user (id, phone, status)          |
| `PUT`  | `/api/user`  | Update `phoneE164` and/or `status`                 |
| `GET`  | `/api/goals` | List the active goal                               |
| `POST` | `/api/goals` | Create a new goal                                  |

### Data model (Prisma / PostgreSQL)

`User`, `Session`, `Activity`, `Wellness`, `Goal`, `Checkpoint`, `Summary`.
Schema lives in `libs/shared/database/prisma/schema.prisma`.

## Development

Requirements: Node 20+ (Lambdas run on `nodejs22.x`), `pnpm`, and a PostgreSQL
database (Supabase is used in practice).

```bash
# 1. Install dependencies (also generates the Prisma client via postinstall)
pnpm install

# 2. Configure environment
cp .env.example .env      # then fill in values

# 3. Prepare the database
pnpm db:migrate           # run migrations (uses DIRECT_URL / session pooler)
# or, for local dev:
pnpm db:generate

# 4. Run the API + UI together
pnpm dev                  # api on :3001, UI via Vite (proxies /api → :3001)
```

Useful one-off commands:

```bash
pnpm dev:api              # just the Hono API
pnpm dev:ui               # just the Vite UI
pnpm lint                 # eslint .
pnpm test                 # vitest across tracker-core, tracker-sync, shared-utils, garmin
pnpm web:build            # build web UI + API
```

### Environment variables

See [`.env.example`](.env.example). Highlights:

- `DATABASE_URL` / `DIRECT_URL` — Supabase pooler (runtime vs. Prisma migrations).
- `GARMIN_USERNAME` / `GARMIN_PASSWORD` / `GARMIN_TOKENS` — Garmin Connect.
- `GOOGLE_GENERATIVE_AI_API_KEY` — Gemini for summaries.
- `TWILIO_*` — outbound SMS.
- `SENTRY_WEB_DSN` / `SENTRY_API_DSN` — error monitoring (public DSNs, safe to expose).
- `API_PORT` — local API port (default `3001`).
- `SUMMARY_FUNCTION_NAME` — in production, the summary Lambda the worker invokes
  asynchronously instead of running the local lib.

## Deployment

Secrets for the Lambdas live in the **AWS SSM Parameter Store** (not in the function
env). Push them from your local `.env` with the `sync-ssm` targets, then deploy.

```bash
# 1. Push secrets to SSM
pnpm worker:sync-ssm      # SSM_PREFIX=/oefen/worker
pnpm summary:sync-ssm     # SSM_PREFIX=/oefen/summary

# 2. Build + deploy each Lambda (AWS SAM)
pnpm worker:deploy        # sam build && sam deploy (apps/worker)
pnpm summary:deploy       # sam build && sam deploy (apps/summary)

# 3. Local invoke for testing a Lambda
pnpm worker:invoke
pnpm summary:invoke
```

- **web** deploys to **Vercel** (see `apps/web/vercel.json`).
- **worker** runs on a CloudWatch/EventBridge Scheduler at `09:00 America/New_York`
  daily (`oefen-worker-daily`).
- **summary** is invoked asynchronously by the worker when a checkpoint is frozen.

Observability: Sentry for the web UI and API, and structured JSON (CloudWatch) logging
for the Lambdas.

## Notes

- The `worker` Lambda rethrows on failure so the scheduler's retry policy can retry the
  run (returning a 5xx still counts as a successful invoke).
- Summaries are strictly factual: the agent is instructed to describe only numbers
  present in the checkpoint and never to advise or speculate.
