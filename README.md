# Hytrax GTM

Evidence-grounded AI prospect research and outreach orchestration.

This repository is the first executable vertical slice of the planned Hytrax GTM SaaS:

`website or HTML upload -> cited company intelligence -> ICP candidate research -> policy-checked drafts -> reply triage`

The product is designed for Cloudflare Workers, Hyperdrive/PostgreSQL, LangGraphJS, and isolated Python services. The current local slice runs without cloud credentials and without an LLM key by using deterministic extraction and a demo provider.

## Current status

- Next.js web application with website URL and bounded HTML-upload flows.
- Hono Cloudflare Worker API with `/health`, `/v1/intelligence`, `/v1/research/prospects`, and reviewable outreach endpoints.
- LangGraphJS graphs that fetch a public page, fall back to the public reader on Cloudflare origin-DNS failures, score candidate sites against ICP signals, and preserve title, description, headings, links, social profiles, and public contact-link evidence.
- Shared Zod contracts and a baseline outreach policy engine.
- PostgreSQL/pgvector foundation migration for the production tenancy model.
- Python research service with a pinned Agent Reach upstream commit, public-reader adapter, redirect-safe SSRF checks, and local doctor/read commands.
- No connector sends email, social messages, SMS, WhatsApp, or voice. Drafts are explicitly blocked until campaign, sender, recipient, and policy gates pass.

Gmail, enrichment-provider, local Reach Runner session jobs, voice, durable database persistence, and production connector authorization remain next milestones. The contracts and graph boundaries are already shaped for those additions without replacing the web or API layer.

## Requirements

- Node.js 20.9+ (Node 22 LTS is recommended for production).
- pnpm 10+.
- Python 3.12+ and uv for the optional research service.
- Cloudflare Wrangler is installed as a repository dev dependency.
- Docker and Terraform are optional until the container and infrastructure deployment milestones.

## Run locally

```powershell
pnpm install
pnpm run doctor

# Terminal 1
pnpm dev:api

# Terminal 2
pnpm dev
```

Open <http://localhost:3000>, enter a public website URL, and run the intelligence pass. The API runs on <http://localhost:8787>.

The UI also supports a single HTML export (maximum 5 MB) and shows the research and outreach-draft panels. Uploads are analyzed in memory and are not persisted by this slice.

The API routes are:

- `POST /v1/intelligence` — fetch and analyze one public page.
- `POST /v1/intelligence/upload` — analyze one HTML/XHTML file plus its public source URL.
- `POST /v1/runs/site-intelligence` — enqueue the same job on the Cloudflare Workflow binding.
- `POST /v1/research/prospects` — sequentially research up to 25 candidate URLs against an ICP signal set.
- `POST /v1/outreach/drafts` — generate an evidence-aware email and two follow-up drafts; this never sends.
- `POST /v1/outreach/replies/draft` — classify a reply and produce a human-reviewable response or suppression recommendation.

## Optional Agent Reach environment

The research service keeps Agent Reach local and isolated. It never receives outbound credentials from the web app.

```powershell
uv venv services/research/.venv
uv pip install --python services/research/.venv/Scripts/python.exe -e services/research
services/research/.venv/Scripts/python.exe -m hytrax_research doctor
services/research/.venv/Scripts/python.exe -m hytrax_research read https://example.com
```

Agent Reach is an upstream open-source capability router. Its channel dependencies and login/session requirements are checked locally; the SaaS does not store browser cookies.

The installed source is pinned in `services/research/pyproject.toml` and `services/research/uv.lock`. The local adapter deliberately keeps session-bound social work on the user-controlled Reach Runner; no cookies or provider credentials cross into the Worker.

## Checks and deployment

```powershell
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
uv run --project services/research --locked pytest services/research/tests -q
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/smoke-browser-direct.ps1
```

The API Worker is deployed at <https://hytrax-gtm-api-dev.manojhv13.workers.dev> and the current static web deployment is live at <https://hytrax-gtm-web-dev.pages.dev>. The web UI is currently a static Next export on Cloudflare Pages, which is enough for this client-side slice. OpenNext remains configured for a future SSR upgrade, but its native `sharp` bundling is unreliable on Windows. Configure the `production` GitHub environment with `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `NEXT_PUBLIC_API_URL`, and `ALLOWED_ORIGIN`, then run the manually gated `.github/workflows/deploy-cloudflare.yml` workflow.

## Production direction

- `apps/web`: Next.js static export on Cloudflare Pages today; OpenNext Workers configuration retained for the SSR upgrade.
- `apps/api`: Hono Worker, OpenAPI, auth, webhooks, policy gates.
- `packages/graph`: LangGraphJS reasoning graphs and Postgres checkpoints.
- `services/research`: Crawl4AI and Agent Reach in an isolated Cloudflare Container.
- `services/voice`: Pipecat in a Cloudflare Container with Twilio/Telnyx media streams.
- Hyperdrive to managed PostgreSQL/pgvector, R2 for documents/evidence, Queues and Workflows for durable jobs.

See `docs/` for the architecture, security boundaries, provider model, and deployment runbooks as they are added.
