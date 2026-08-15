# Architecture notes

## Local vertical slice

The current slice proves the complete reviewable workflow while keeping provider
credentials and durable tenant storage out of the local request:

1. The web app sends a public HTTP(S) URL or an HTML export to the API Worker.
2. The API invokes a LangGraphJS site-intelligence graph. The graph blocks obvious private/link-local targets, bounds HTML, extracts structural signals, and creates a source evidence record. If a target returns Cloudflare HTTP 530, it retries through the public reader path before returning a diagnostic that points to DNS or an HTML upload.
3. The research graph scores supplied candidate sites against explicit ICP signals and carries public social/contact links and their evidence forward.
4. The outreach graph creates a custom email and follow-up drafts, then runs the baseline policy decision. A draft is never a send command.
5. The reply triage function classifies opt-outs, out-of-office replies, questions, and positive replies. An opt-out produces a suppression recommendation and no suggested reply.
6. The approval-first control plane queues a GTM mission, pauses before a consequential connector action, records the human decision, and exposes runs, connectors, approvals, and audit activity in the command-center dashboard. The local store is intentionally in memory; `database/migrations/0002_control_plane.sql` is the durable production schema.

This proves the contracts, graph execution, API boundary, D1-backed run
records, tenant identity seam, approval snapshot, and user-facing evidence
review before provider credentials or durable cloud resources are introduced.

## Production transition

The synchronous graph becomes a Workflow-backed run. The current Worker uses
D1 for the durable control-plane slice and Workflows for mission pause/resume;
graph checkpoints, evidence retention, and high-volume queues move to
PostgreSQL/Hyperdrive, R2, and Queue/Workflow infrastructure in the scale
phase. Crawl4AI and Agent Reach remain separate research adapters. A policy
decision is required before every outbound tool call. Replies and approvals
resume the same graph thread rather than creating a new conversation state.

## Runtime map

| Component           | Local runtime                    | Cloud runtime                              | Responsibility                                               |
| ------------------- | -------------------------------- | ------------------------------------------ | ------------------------------------------------------------ |
| `apps/web`          | Next dev server on `3000`        | Cloudflare Pages static export             | URL/upload intake, review UI, draft review                   |
| `apps/api`          | Wrangler local Worker on `8787`  | `hytrax-gtm-api-dev` Worker                | typed API, CORS, policy boundary, Workflow enqueue           |
| `packages/graph`    | Node/Vitest                      | Worker bundle                              | LangGraph site/research graphs and deterministic draft seams |
| `services/research` | isolated Python `uv` environment | future non-root container                  | Agent Reach adapter and session-bound local runner boundary  |
| PostgreSQL          | not provisioned                  | future managed Postgres through Hyperdrive | tenant rows, evidence, checkpoints, RLS                      |

## Non-negotiable boundaries

- Website, uploaded documents, search results, and social content are untrusted data.
- A missing `www` alias is retried against the same host without `www`; the requested URL remains in the result while evidence uses the URL that actually returned HTML. This handles common Cloudflare 530/1016 partial-CNAME setups without silently following private targets.
- Local session research is read-only and cookie-local.
- Outbound tools are official connectors only.
- Tenant secrets are envelope-encrypted and absent from graph state.
- An approval snapshot and current policy permit are required for sends.
- A verified business email is not inferred from a public `mailto:` link; extracted contacts remain `unverified` until an approved verifier says otherwise.
- Agent Reach is a local capability router, not a credential vault for the SaaS. Session cookies remain on the user-controlled runner.
