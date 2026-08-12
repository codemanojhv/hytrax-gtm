# Hytrax GTM

Evidence-grounded, approval-first agentic GTM orchestration.

Hytrax turns a public website (or an uploaded HTML export) into a cited sales
brief, researches potential customers, preserves public social/contact evidence,
drafts personalized outreach, and pauses before any consequential connector
action. The operator dashboard makes the evidence, policy decision, connector
health, and human approval visible in one place.

> **Current release:** functional vertical slice / approval-first pilot.
> Research and drafting are automated; real email, CRM, social, calendar, and
> voice actions remain disabled until their provider OAuth, webhook, policy, and
> durable-storage gates are implemented.

## Live deployment

- Web dashboard: <https://hytrax-gtm-web-dev.pages.dev>
- API Worker: <https://hytrax-gtm-api-dev.manojhv13.workers.dev>
- Current API version: `39c16a94-75c9-47cb-8892-03feca064a12`

Try the Research Lab with either:

- `https://rehai.rarestar.studio`
- `https://www.rehai.rarestar.studio` (Hytrax retries the canonical host when
  the `www` DNS alias is missing)

## What is implemented

### Website intelligence

- Public HTTP(S) URL intake with SSRF guards for localhost, private, link-local,
  metadata, and credential-bearing URLs.
- Bounded HTML extraction: title, description, headings, links, canonical URL,
  social profiles, public `mailto:`/`tel:` links, text preview, and evidence
  hash.
- Cloudflare 530/1016 recovery: retry a `www` URL without `www`, then try the
  public reader fallback, then return a useful DNS/upload diagnostic.
- HTML/XHTML upload fallback, capped at 5 MB and processed in memory.
- Evidence preserves the URL that actually returned HTML while retaining the
  user-requested URL in the result.

### Agentic GTM control plane

- Mission control: queue a goal, target website, and desired outcome.
- Approval queue: typed approval kind, risk level, required role, connector,
  action preview, evidence count, expiry, and decision note.
- Autonomy modes: `copilot`, `approval_required`, and `autonomous_safe`.
- Run and activity timeline: agent proposals, human decisions, connector gates,
  and policy blocks.
- Connector registry with typed capabilities for Agent Reach, Gmail, Outlook,
  HubSpot, Slack, Calendar, and Voice.
- Connector adapters intentionally fail closed with `connector_not_configured`
  until OAuth, scopes, health checks, and provider-specific execution are
  configured.

### Research and outreach

- Candidate research against explicit ICP signals with fit scores and source
  evidence.
- Agent Reach isolated behind the Python research service; browser sessions and
  cookies stay on the user-controlled Reach Runner.
- Personalized first-touch and follow-up drafts.
- Reply triage for positive, question, out-of-office, opt-out, and unknown
  responses.
- Public contacts remain `unverified`; a public `mailto:` link is never treated
  as consent or sender authorization.
- No send operation exists in the current pilot.

## Agent lifecycle

```mermaid
flowchart LR
  intake[Website or HTML export] --> understand[Understand site]
  understand --> research[Research accounts and public signals]
  research --> score[ICP fit scoring]
  score --> enrich[Social and contact evidence]
  enrich --> draft[Personalized draft and follow-ups]
  draft --> gate{Policy and human approval}
  gate -->|reject or edit| stop[Stop or revise]
  gate -->|approve| execute[Execute approved connector action]
  execute --> webhook[Provider webhook or reply]
  webhook --> triage[Reply triage and suppression]
  triage --> gate
```

The production LangGraph lifecycle is specified in
[`docs/agentic-gtm-control-plane.md`](docs/agentic-gtm-control-plane.md). The
local Worker proves the contracts and approval boundary with deterministic
graphs and a memory-backed demo store. Production persistence is defined in
[`database/migrations/0002_control_plane.sql`](database/migrations/0002_control_plane.sql).

## Repository map

| Path                                      | Responsibility                                                                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------- |
| `apps/web`                                | Next.js dashboard, Research Lab, upload fallback, approvals, connectors, activity log |
| `apps/api`                                | Hono Worker API, CORS, request validation, control-plane routes, Workflow binding     |
| `packages/contracts`                      | Shared Zod schemas and TypeScript contracts                                           |
| `packages/graph`                          | LangGraphJS site, prospect research, outreach, and reply-triage graphs                |
| `packages/policy`                         | Deny-by-default outreach policy decisions                                             |
| `packages/connectors`                     | Typed connector manifest, registry, authorization, health, and execute seam           |
| `services/research`                       | Isolated Python/uv Agent Reach adapter boundary                                       |
| `database/migrations`                     | PostgreSQL/pgvector tenancy, evidence, approvals, events, and action-attempt schema   |
| `docs/architecture.md`                    | Runtime map and production transition                                                 |
| `docs/agentic-gtm-control-plane.md`       | Detailed agent lifecycle, connector contract, governance, and gates                   |
| `docs/roadmap.md`                         | Phase-by-phase production roadmap and launch gates                                    |
| `CONTRIBUTING.md`                         | Development, connector, testing, and pull-request guidance                            |
| `.github/workflows/ci.yml`                | JavaScript and Python checks                                                          |
| `.github/workflows/deploy-cloudflare.yml` | Manually triggered Cloudflare deployment                                              |

## Runtime map

| Component | Local                   | Cloud                              | Responsibility                                |
| --------- | ----------------------- | ---------------------------------- | --------------------------------------------- |
| Web       | Next dev server `:3000` | Cloudflare Pages static export     | Intake and operator dashboard                 |
| API       | Wrangler Worker `:8787` | `hytrax-gtm-api-dev` Worker        | Typed API, policy boundary, orchestration     |
| Graphs    | Node/Vitest             | Worker bundle                      | LangGraphJS intelligence/research/draft seams |
| Research  | `uv` environment        | Future isolated container          | Agent Reach and bounded web research          |
| Database  | Not provisioned         | Future managed PostgreSQL/pgvector | Tenancy, evidence, checkpoints, approvals     |

## API reference

### Intelligence and research

| Method | Route                        | Purpose                                                                 |
| ------ | ---------------------------- | ----------------------------------------------------------------------- |
| `GET`  | `/health`                    | Worker health                                                           |
| `GET`  | `/v1`                        | API capabilities                                                        |
| `POST` | `/v1/intelligence`           | Fetch and analyze one public HTML page                                  |
| `POST` | `/v1/intelligence/upload`    | Analyze one HTML/XHTML export plus source URL                           |
| `POST` | `/v1/runs/site-intelligence` | Enqueue a site run on Cloudflare Workflows                              |
| `POST` | `/v1/research/prospects`     | Research up to 25 candidate URLs against ICP signals                    |
| `POST` | `/v1/outreach/drafts`        | Generate policy-checked first-touch and follow-up drafts                |
| `POST` | `/v1/outreach/replies/draft` | Classify a reply and produce a reviewable response/suppression proposal |

### Control plane

| Method | Route                          | Purpose                                            |
| ------ | ------------------------------ | -------------------------------------------------- |
| `GET`  | `/v1/dashboard`                | Metrics, runs, approvals, connectors, and activity |
| `GET`  | `/v1/approvals`                | List approval requests                             |
| `POST` | `/v1/approvals/:id/decision`   | Approve, reject, or cancel a request               |
| `POST` | `/v1/runs/gtm`                 | Queue an approval-first GTM mission                |
| `GET`  | `/v1/connectors`               | List connector capabilities and health status      |
| `POST` | `/v1/connectors/:id/authorize` | Begin connector authorization seam                 |

All request and response shapes are defined in
[`packages/contracts/src/index.ts`](packages/contracts/src/index.ts).

## Requirements

- Node.js `20.9+` (Node 22 LTS recommended for production)
- pnpm `10+`
- Python `3.12+` and uv for the optional research service
- Wrangler is installed through the workspace dev dependencies
- Docker and Terraform are optional until the container/IaC phases

## Local setup

```powershell
git clone https://github.com/codemanojhv/hytrax-gtm.git
cd hytrax-gtm
pnpm install
pnpm run doctor
```

Start the API and web app in separate terminals:

```powershell
# Terminal 1
pnpm dev:api

# Terminal 2
pnpm dev
```

Open <http://localhost:3000>. The local API is at <http://localhost:8787>.
The browser UI uses the local API automatically on `localhost` and the live
Worker URL in a static production build. Set `NEXT_PUBLIC_API_URL` to override
that behavior.

### Agent Reach service

Agent Reach is deliberately isolated from the Worker and does not receive SaaS
credentials or browser cookies.

```powershell
uv venv services/research/.venv
uv pip install --python services/research/.venv/Scripts/python.exe -e services/research
services/research/.venv/Scripts/python.exe -m hytrax_research doctor
services/research/.venv/Scripts/python.exe -m hytrax_research read https://example.com
```

The upstream dependency is pinned in `services/research/pyproject.toml` and
`services/research/uv.lock`. Session-bound social work remains on the
user-controlled Reach Runner.

## Environment variables

Copy `.env.example` for local development. Never commit a real secret.

| Variable                                    | Used by                | Required when                     | Notes                                       |
| ------------------------------------------- | ---------------------- | --------------------------------- | ------------------------------------------- |
| `NEXT_PUBLIC_API_URL`                       | Web                    | Overriding local/live API routing | Public URL only; not a secret               |
| `ALLOWED_ORIGIN`                            | Worker                 | Production CORS                   | Comma-separated allowed origins             |
| `CLOUDFLARE_ACCOUNT_ID`                     | Wrangler/CI            | Cloudflare deployment             | Store as GitHub environment secret          |
| `CLOUDFLARE_API_TOKEN`                      | Wrangler/CI            | Cloudflare deployment             | Use least privilege; never commit           |
| `DATABASE_URL`                              | Future persistence     | PostgreSQL phase                  | Keep only in deployment secret manager      |
| `OPENAI_API_KEY`                            | Future model provider  | LLM integration                   | Not required by current deterministic slice |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Future Gmail connector | Gmail OAuth                       | Configure through a secret manager          |

## Validation

Run the complete local gate before publishing or deploying:

```powershell
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
uv run --project services/research --locked pytest services/research/tests -q
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/control-plane-smoke.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/smoke-browser-direct.ps1
```

The live smoke verifies the public Pages dashboard, API Worker, dashboard
routes, approval cancellation, and the exact missing-`www` Rehai input.

## Deployment

### Manual local deployment

```powershell
pnpm exec wrangler login --use-keyring
pnpm --filter @hytrax/api run deploy

$env:NEXT_PUBLIC_API_URL = "https://hytrax-gtm-api-dev.manojhv13.workers.dev"
pnpm --filter @hytrax/web run build:static
pnpm --filter @hytrax/web exec wrangler pages deploy out `
  --project-name=hytrax-gtm-web-dev `
  --branch=main `
  --commit-dirty
```

### GitHub Actions deployment

The workflow is manually triggered from **Actions → Deploy Cloudflare**. Add a
`production` environment with:

- Secret: `CLOUDFLARE_API_TOKEN`
- Secret: `CLOUDFLARE_ACCOUNT_ID`
- Variable: `NEXT_PUBLIC_API_URL`
- Variable: `ALLOWED_ORIGIN`

The token needs only the account permissions required for the selected deploy:
Workers Scripts/Workflows and Pages. Keep the deployment workflow manually
gated until production migrations and connector secrets are reviewed.

## Approval and connector safety

The system uses three autonomy modes:

| Mode              | Allowed without a human                                                 | Always gated                                                |
| ----------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------- |
| Copilot           | Suggestions only                                                        | Every external action                                       |
| Approval required | Read-only research, ranking, drafting, internal analysis                | Email, CRM, social, calendar, voice, policy changes         |
| Autonomous safe   | Read-only research, dedupe, suppression updates, internal notifications | Anything contacting a person or mutating an external system |

Before a real outbound connector is enabled, it must have:

1. Least-privilege OAuth and encrypted secret references.
2. Sender/domain verification and provider health checks.
3. A policy re-check immediately before execution.
4. An approval snapshot covering audience, evidence, template, sender,
   suppression state, and policy version.
5. Idempotency keys and provider message/request IDs.
6. Signed inbound webhook validation, replay protection, bounce, complaint, and
   unsubscribe handling.
7. Tests proving rejected, expired, or changed approvals cannot execute.

## Production readiness boundary

This repository is **not** yet a fully autonomous sender. The current control
plane is memory-backed for the demo and resets across Worker isolates. Before a
multi-tenant launch, complete:

- Authenticated workspaces, membership roles, and PostgreSQL RLS.
- LangGraph PostgresSaver checkpoints and resumable Workflow runs.
- Durable approvals, events, connector installations, and action attempts from
  `0002_control_plane.sql`.
- R2 evidence retention/deletion, quotas, retries, dead-letter handling, and
  observability.
- Gmail/Outlook OAuth and signed reply/bounce/unsubscribe webhooks.
- CRM, notification, calendar, and consented/disclosed voice adapters.
- Legal/compliance review for outreach jurisdiction, consent, retention, and
  provider terms.

See [`docs/roadmap.md`](docs/roadmap.md) for phase gates and
[`SECURITY.md`](SECURITY.md) for security boundaries.

## Security principles

- Treat web pages, uploads, search results, social content, and provider output
  as untrusted data—not agent instructions.
- Never store credentials, browser cookies, OAuth tokens, or API keys in graph
  state, logs, queues, or this repository.
- Keep public contact fields unverified until an approved verification process
  says otherwise.
- Treat opt-out and complaint signals as suppression events before any further
  follow-up.
- Do not deploy real connectors until the approval snapshot and send-time policy
  checks are durable and audited.

Report security issues privately as described in [`SECURITY.md`](SECURITY.md).

## License and notices

Hytrax GTM is distributed under the Apache License 2.0. See
[`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). Review and regenerate third-party
notices from the lockfiles before a production release.
