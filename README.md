# Eris Personal Productivity Assistant

Eris is a personal productivity assistant built on Cloudflare. It combines a React UI with a Cloudflare Worker + D1 database and Workers AI to parse natural language, enrich tasks, and keep everything in sync.

## Features
- Natural language task entry (Parse) that pre-fills the Create Task form.
- Task table with inline editing, batch actions, and AI-powered enrichments.
- AI tools: suggest priority, estimate duration, categorize task, and an orchestrated full-assist flow.
- Bounded multi-turn parsing context through `CommandParserDO`.
- Cloudflare D1 persistence with migrations and indexed queries.
- Clean, dark UI with consistent UX for edit/save and batch actions.
- Dictation: record up to 30 seconds, review the Whisper transcript, then parse it into a task.
- Deterministic daily planner with quarter-hour blocks, fixed-event protection, free-time gaps, and an explanation of what did not fit.
- Read-only GitHub inbox with separate personal and work installations, selected repositories, Projects, and sync health. Add any item to your tasks to plan time for it.

## Architecture
- **Frontend (app/)**: Vite + React + MUI UI, calling a Worker API.
- **Backend (worker/)**: Cloudflare Worker with REST endpoints, D1 for storage, and Workers AI for inference.
- **Durable Objects**: `CommandParserDO` stores the four most recent successful parsing turns per client session.

## AI Usage
Workers AI is invoked via the `AI` binding in the Worker (`wrangler.toml`). The current model is:
- Primary: `@cf/meta/llama-3.3-70b-instruct-fp8-fast`
- Fallback: `@cf/meta/llama-3-8b-instruct`

Dictation uses `@cf/openai/whisper-large-v3-turbo`. The browser converts each recording to 16 kHz mono WAV, so the Worker can derive the duration from the size and reject anything over 30 seconds before calling the model. Eris does not store recordings.

AI endpoints:
- `POST /api/ai/transcribe`
- `POST /api/ai/parse-task`
- `POST /api/ai/suggest-priority`
- `POST /api/ai/estimate-duration`
- `POST /api/ai/categorize-task`
- `POST /api/ai/full-assist` (parse → priority → categorize → estimate → persist)

Observability endpoints:
- `GET /api/metrics/ai/summary`
- `GET /api/metrics/ai/recent?limit=20`

These endpoints currently require the same deployment-level protection as the task API. Do not expose or deploy them publicly until the single-user access boundary is configured.

## Cloudflare Assignment Mapping
This project is aligned to the optional Cloudflare AI-powered application assignment requirements.

1. **LLM integration (Workers AI / Llama 3.3)**
- Implemented in `worker/src/ai/aiService.ts` with a Llama 3.3 primary model and fallback model.

2. **Workflow / coordination (Workers or Durable Objects)**
- Implemented in `worker/src/index.ts` (Worker API orchestration) and `worker/src/durable-objects/CommandParserDO.ts` (session context + multi-turn parsing).

3. **User input via chat or voice**
- Implemented as typed or dictated input in a Raycast-style palette (`Cmd/Ctrl+K`) in `app/src/components/NaturalLanguageInput.tsx`.
- Includes compact, bounded thread context for follow-up commands.

4. **Memory or state**
- Implemented via Durable Object session history and persistent D1 storage (`tasks`, `schedule_entries`, `analytics_aggregates`, `ai_requests`).

## Measurable Evals
Benchmark fixtures and runner live under `worker/scripts`.

- Cases file: `worker/scripts/benchmark-cases.json`
- Runner: `worker/scripts/benchmark-ai.js`
- Command:

```bash
cd worker
npm run benchmark
```

The benchmark reports:
- Transport success rate
- Full case pass rate
- Semantic assertion pass rate
- Required-field completeness percentage
- Latency (`avg`, `p50`, `p95`)

Each fixture defines required fields plus semantic assertions for values that can be judged reliably, such as explicit priority, category, and duration. The command exits non-zero unless every case passes. Benchmark output is environment- and model-dependent, so record a dated snapshot only after running against the intended deployment.

## Durable Object Memory Story (Deterministic Example)
Session memory is managed by `CommandParserDO` and bounded to recent history. The parse route can apply follow-up edits to the last parsed task.

Example flow:

1. Turn 1 input:
`"Book dentist appointment next Tuesday"`

2. Parsed output (example):

```json
{
	"title": "Book dentist appointment",
	"priority": "medium",
	"category": "personal",
	"subcategory": "Health",
	"due_date": "<next Tuesday>",
	"estimated_duration": 60,
	"note": null
}
```

3. Turn 2 follow-up:
`"make it high priority and 45 minutes"`

4. Merged output (example):

```json
{
	"title": "Book dentist appointment",
	"priority": "high",
	"category": "personal",
	"subcategory": "Health",
	"due_date": "<next Tuesday>",
	"estimated_duration": 45,
	"note": null
}
```

Memory path:
`NaturalLanguageInput -> /api/ai/parse-task -> CommandParserDO -> aiService.parseWithHistory`

Reset behavior:
- `new session` in the palette resets the current client session id.
- Persisted tasks in D1 are not deleted by session resets.

## AI Request Observability
Each AI endpoint write records to `ai_requests` with:
- an opaque request ID
- `kind`
- `status` (`success` or `error`)
- `duration_ms`
- `model`
- a bounded machine-readable error code (if any)

Task text and model output are not stored in AI telemetry. Telemetry failures are reported to operational logs but do not change the user-facing AI response.


## Data Model (D1)
Primary tables:
- `tasks`
- `schedule_entries`
- `analytics_aggregates`
- `ai_requests`

### Calendar integration boundary

Schedule entries distinguish local Eris blocks from external calendar events using `source`, `external_calendar_id`, `external_event_id`, `external_etag`, and `sync_status`. Imported events are locked busy blocks, so re-planning cannot overwrite them. A Google Calendar adapter can therefore pull events into the same schedule model and push local task blocks back without changing the planner. OAuth credentials and refresh tokens should remain server-side (preferably encrypted), never in the React application or D1 as plaintext.

Every production Worker route validates a Cloudflare Access JWT and permits only `ERIS_ALLOWED_EMAIL`; schedule entries are additionally scoped to that verified email. Configure `TEAM_DOMAIN`, `POLICY_AUD`, `ERIS_ALLOWED_EMAIL`, and `ERIS_ALLOWED_ORIGIN`, protect the complete Worker hostname with a one-email Access policy, and allow identity-free `OPTIONS` preflights to reach the Worker's restrictive CORS handler. Local Wrangler requests use the isolated `local-dev` owner only when `ERIS_LOCAL_DEV=true` is present in `worker/.dev.vars` and the request uses a loopback hostname. The public frontend opens the interactive workspace with synthetic tasks, budgeted Workers AI parsing with a local fallback, and an in-memory daily planner. The **What’s Next** view ranks demo tasks that fit your available time and explains the order using task deadlines and priorities. The GitHub tab shows sample issues and reviews that can be added to the demo tasks. Demo changes reset on reload, and connected accounts stay private. Use **Owner sign in** to open the private workspace. See [docs/operations.md](docs/operations.md) for deployment and lockout recovery.

Migrations live in [worker/db/migrations](worker/db/migrations).

### GitHub connector setup

The GitHub tab is private behind the existing Cloudflare Access boundary. Register a GitHub App for this deployment with **Metadata (read)**, **Issues (read)**, **Pull requests (read)**, and **Organization Projects (read)**. Do not grant Contents or any write permission. Enable expiring user-to-server tokens and set its OAuth callback to `https://<protected-worker-host>/api/github/oauth/callback`. Install the app on selected repositories for a personal account or an approved organization. An organization administrator may need to approve the installation and its requested permissions.

For user-owned personal Projects, register a separate GitHub OAuth App with callback `https://<protected-worker-host>/api/github/projects/callback`. Leave **Expire user access tokens** enabled: Eris encrypts and rotates its refresh token. Eris requests only its `read:project` scope. This authorization is optional for the repository inbox, but required for full personal Projects. The OAuth App does not request `repo` scope. The two callbacks must be covered by the same Cloudflare Access application as the Worker API; the signed-in owner must be able to return to them in the browser.

Set these Worker secrets with `wrangler secret put`, never in frontend variables or source control:

- `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_PRIVATE_KEY` (the GitHub App's private key PEM)
- `GITHUB_TOKEN_ENCRYPTION_KEY` (32 random bytes, base64url encoded; retain securely to decrypt existing connections)
- `GITHUB_PROJECT_OAUTH_CLIENT_ID`, `GITHUB_PROJECT_OAUTH_CLIENT_SECRET` for personal Projects

Apply migrations through `0007_github_item_details.sql` before deploying the Worker. In the GitHub tab, install the App, authorize it, choose the verified installation, select repositories, and refresh. Repeat for a work organization. Personal Projects need the separate **Authorize Projects** action after connecting. The dashboard defaults to Personal; Work and All are explicit views.

The Worker runs a daily pull sync at **10:00 UTC** (6 a.m. Eastern during daylight saving time, 5 a.m. otherwise). Manual refresh is available in the tab. Issues and pull requests use an overlapping incremental window; a full reconciliation runs at least weekly to remove deleted records. Large full scans save pagination progress and continue on later daily or manual syncs. Labels, milestones, and selected Project fields are refreshed as snapshots. Project item detail is fetched only after its repository is confirmed selected. Rate-limit backoff and permission failures are visible per installation. A disconnected or revoked installation has its local cache and credentials purged. Syncing never sends GitHub content to an AI model, and cached work records carry a sensitive marker. **Add to tasks** copies an item's title, repository, number, and link into an ordinary task. That task does not carry the marker, and it stays after you disconnect GitHub. If you then run an AI action on the task, its title and description go to Workers AI. OpenAI is used only when a request selects it, and a task that contains a GitHub link also needs explicit work-context consent. Webhooks and GitHub write actions are outside this version.

## Running locally

### Prerequisites
- Node.js 22+
- Cloudflare Wrangler (`npm i -g wrangler`) or use the local dev dependency in `worker/`

### 1) Install dependencies
```bash
cd app
npm install

cd ../worker
npm install
```

### 2) Configure local API URL
Create/update [app/.env.local](app/.env.local):
```dotenv
VITE_API_URL=http://localhost:8787
```

### 3) Set up D1
In the Worker folder, create/verify your D1 database and run migrations:
```bash
wrangler d1 create productivity-db
wrangler d1 migrations apply productivity-db
```
Ensure the `database_id` in [worker/wrangler.toml](worker/wrangler.toml) matches your created DB.

### 4) Run the Worker (API)
```bash
cd worker
npm run dev
```
The Worker should be available at `http://localhost:8787`.

### 5) Run the frontend
```bash
cd app
npm run dev
```
The UI should be available at `http://localhost:5173` and will call the Worker API.

## Deployment notes

Run the full release gate and review the backup, restore, deletion, migration, and rollback procedures in [docs/operations.md](docs/operations.md) before deploying.

### Worker
Deploy from the worker folder:
```bash
cd worker
npm run deploy
```

### Pages (frontend)
When deploying to Cloudflare Pages, set a production env var:
```
VITE_API_URL=https://<your-worker>.workers.dev
```
Then rebuild/redeploy so the built frontend points to the remote Worker.

## Repository structure
- `app/` – Vite + React UI
- `worker/` – Worker API + D1 + AI
- `worker/db/migrations/` – D1 schema migrations

## Durable Object
`CommandParserDO` is registered and used by `/api/ai/parse-task` for bounded contextual parsing and multi-turn history. Starting a new client session selects a new Durable Object; it does not delete persisted tasks.
