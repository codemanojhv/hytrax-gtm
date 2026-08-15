# Hytrax GTM

Evidence-grounded, approval-first agentic GTM orchestration.

Hytrax is an autonomous, approval-first GTM employee. Give it one company
website: it understands the offer, infers the ICP, chooses discovery queries,
finds and ranks candidate accounts, preserves public evidence and business
contact routes, prepares an outreach sequence, and presents one complete
decision packet. The operator approves or rejects; the same durable workflow
then resumes and executes only through healthy, authorized connectors.

> **Current release:** durable, approval-first GTM operating plane. D1
> persistence, tenant-scoped auth seams, LangGraph planning, exact campaign
> snapshots, readiness checks, lead/report APIs, signed inbound webhook
> boundaries, and connector setup references are live. Real prospect email
> remains blocked until a provider OAuth adapter, sender verification, contact
> verification, and a provider receipt are all healthy; the system never claims
> a send occurred without that receipt.

## Live deployment

- Previous dev deployment: <https://hytrax-gtm-web-dev.pages.dev>
- Previous dev API: <https://hytrax-gtm-api-dev.manojhv13.workers.dev>
- The production-plane changes in this checkout are local until migrations,
  Supabase auth, secret references, and Cloudflare deployment approval are
  completed.

Try the Research Lab with either:

- `https://rehai.rarestar.studio`
- `https://www.rehai.rarestar.studio` (Hytrax retries the canonical host when
  the `www` DNS alias is missing)

## Operator experience

1. Paste the company website and click **Start employee**.
2. Hytrax derives the target audience and discovery strategy by itself.
3. It researches public company sites, scores fit, gathers public business
   contact routes, and drafts the first touch plus follow-ups.
4. The dashboard shows one approval packet: audience, chosen accounts, fit
   reasons, contact counts, message preview, planned actions, and blocked
   actions.
5. Click **Approve** to resume the durable Cloudflare Workflow. Rejecting stops
   the run before any external action.
6. If a required connector is missing, Hytrax creates the next concrete setup
   approval and preserves the approved plan. It does not silently skip or invent
   execution.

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

- One-field mission control: only the company website is required.
- Workers AI structured planning with a deterministic, evidence-only fallback.
- Autonomous ICP, target-role, query, offer, CTA, and message inference.
- Cloudflare Web Search discovery binding with source-site relationship-graph
  fallback. The current Cloudflare account reports `account_disabled` for Web
  Search, so live runs expose that as a connector blocker instead of inventing
  prospects.
- Approval queue: typed approval kind, risk level, required role, connector,
  action preview, audience, chosen accounts, fit reasons, message, evidence
  count, expiry, and decision note.
- Durable `waitForEvent` approval: approve/reject sends an event to the exact
  running Workflow instance.
- Cloudflare D1 persistence for workspaces, runs, approvals, prospects,
  messages, suppressions, connector installations, and audit events.
- Immutable campaign snapshots: the approval packet carries the exact
  per-recipient first touch and follow-up sequence plus a snapshot hash.
- Lead room and daily/weekly/monthly growth reports are computed from stored
  run, approval, campaign-message, reply, and suppression events.
- Autonomy modes: `copilot`, `approval_required`, and `autonomous_safe`.
- Run and activity timeline: agent proposals, human decisions, connector gates,
  and policy blocks.
- Connector registry with typed capabilities for Agent Reach, Exa, Apollo,
  ZeroBounce, Gmail, Outlook, HubSpot, Slack, Calendar, and Voice.
- Workspace setup stores secret-manager references only; raw API keys and OAuth
  tokens are rejected at the API boundary and never persisted.
- Connector adapters intentionally fail closed with `connector_not_configured`
  until OAuth, scopes, health checks, and provider-specific execution are
  configured.

### Research and outreach

- Candidate discovery and research from an AI-derived ICP, with fit scores and
  source evidence. The manual research lab remains only as a diagnostic view.
- Agent Reach isolated behind the Python research service; browser sessions and
  cookies stay on the user-controlled Reach Runner.
- Personalized first-touch and follow-up drafts.
- Reply triage for positive, question, out-of-office, opt-out, and unknown
  responses.
- Public contacts remain `unverified`; a public `mailto:` link is never treated
  as consent or sender authorization.
- Approved execution fails closed until Gmail or Outlook is connected. No fake
  or simulated provider success is recorded.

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

The lifecycle is specified in
[`docs/agentic-gtm-control-plane.md`](docs/agentic-gtm-control-plane.md). The
deployed Worker uses LangGraph for AI planning and evidence graphs, Cloudflare
Workflows for durable execution and approvals, and D1 for the control-plane
record. PostgreSQL remains the future multi-tenant scale path.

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

| Component | Local                   | Cloud                          | Responsibility                                |
| --------- | ----------------------- | ------------------------------ | --------------------------------------------- |
| Web       | Next dev server `:3000` | Cloudflare Pages static export | Intake and operator dashboard                 |
| API       | Wrangler Worker `:8787` | `hytrax-gtm-api-dev` Worker    | Typed API, policy boundary, orchestration     |
| Graphs    | Node/Vitest             | Worker bundle                  | LangGraphJS intelligence/research/draft seams |
| Research  | `uv` environment        | Future isolated container      | Agent Reach and bounded web research          |
| Database  | Local D1 via Wrangler   | Cloudflare D1                  | Runs, prospects, approvals, replies, audit    |
| AI        | Remote binding          | Workers AI                     | Structured ICP and outreach planning          |
| Discovery | Remote binding          | Cloudflare Web Search          | Candidate company discovery; account-gated    |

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
| `POST` | `/v1/webhooks/email/reply`   | Persist, triage, suppress, or create the next reply approval            |

### Control plane

| Method | Route                          | Purpose                                            |
| ------ | ------------------------------ | -------------------------------------------------- |
| `GET`  | `/v1/dashboard`                | Metrics, runs, approvals, connectors, and activity |
| `GET`  | `/v1/approvals`                | List approval requests                             |
| `POST` | `/v1/approvals/:id/decision`   | Approve, reject, or cancel a request               |
| `POST` | `/v1/runs/gtm`                 | Start the autonomous employee from one website     |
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

| Variable                                    | Used by                | Required when                     | Notes                                     |
| ------------------------------------------- | ---------------------- | --------------------------------- | ----------------------------------------- |
| `NEXT_PUBLIC_API_URL`                       | Web                    | Overriding local/live API routing | Public URL only; not a secret             |
| `ALLOWED_ORIGIN`                            | Worker                 | Production CORS                   | Comma-separated allowed origins           |
| `CLOUDFLARE_ACCOUNT_ID`                     | Wrangler/CI            | Cloudflare deployment             | Store as GitHub environment secret        |
| `CLOUDFLARE_API_TOKEN`                      | Wrangler/CI            | Cloudflare deployment             | Use least privilege; never commit         |
| `DATABASE_URL`                              | Future scale path      | PostgreSQL phase                  | D1 requires no application secret         |
| `OPENAI_API_KEY`                            | Optional provider      | External model integration        | Workers AI uses a binding, not an API key |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Future Gmail connector | Gmail OAuth                       | Configure through a secret manager        |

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

The Worker deploy includes these bindings:

- `DB` → `hytrax-gtm-control-plane-dev` (D1)
- `GTM_EMPLOYEE_WORKFLOW` → `hytrax-gtm-employee-dev`
- `SITE_INTELLIGENCE_WORKFLOW` → `hytrax-site-intelligence-dev`
- `AI` → Workers AI
- `WEB_SEARCH` → Cloudflare Web Search

Apply D1 migrations before a new environment's first deploy:

```powershell
pnpm --filter @hytrax/api exec wrangler d1 migrations apply `
  hytrax-gtm-control-plane-dev --remote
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

This repository is an autonomous researcher/planner with durable approvals; it
is **not yet a fully connected sender**. Before contacting real prospects or
launching a multi-tenant SaaS, complete:

- Remote Supabase/Hyperdrive runtime migration with cross-workspace RLS
  integration tests.
- Gmail or Outlook OAuth, token rotation, sender verification, quota handling,
  and provider idempotency/receipt storage.
- Enable Cloudflare Web Search for the account or connect an approved discovery
  provider such as Agent Reach/Apollo.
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
