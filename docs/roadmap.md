# Production roadmap

This is the implementation order for moving the current vertical slice to a
multi-tenant production system. The current checkout has shipped the durable
D1 control-plane slice, tenant/auth seam, exact approval snapshots, readiness,
lead/report surfaces, signed webhook boundary, and secret-reference connector
setup. Each phase still has a shippable gate; do not enable the next outbound
capability until the previous gate is observable and tested.

The remaining external gates are deliberate: Supabase/Hyperdrive runtime
cutover, workspace-owned model and provider secret resolution, real Exa/Apollo
and ZeroBounce adapters, Gmail/Outlook OAuth/send receipts, R2 retention, and
compliance review. Until those gates pass, the product remains a research and
approval pilot and cannot claim autonomous sending.

## Phase 0 — current foundation

- Next.js web UI on Cloudflare Pages and Hono API Worker.
- LangGraphJS site and candidate-research graphs.
- Bounded URL/HTML intake with SSRF checks and evidence records.
- Agent Reach 1.5.0 pinned to an upstream commit in the isolated Python service.
- Draft email, follow-up, and reply-triage contracts with a deny-by-default policy.
- CI, browser smoke, API smoke, and Python tests.

Gate: the local browser smoke must show a cited site brief, one research match,
and a blocked draft; the live API must pass the same contract checks.

## Phase 1 — tenancy and durable runs

1. Create a managed PostgreSQL 17+ database with `pgvector`.
2. Create a Hyperdrive config and set `DATABASE_URL` only in the deployment secret store.
3. Apply `database/migrations/0001_foundation.sql` with a migration runner.
4. Add authentication and workspace membership before exposing any tenant query.
5. Wrap every transaction in `SET LOCAL app.workspace_id = ...`; add RLS integration tests that attempt cross-workspace reads and writes.
6. Call `PostgresSaver.setup()` once during a controlled migration job, then inject a checkpointer into named graph runs.
7. Move research and outreach jobs behind Queues + Workflows with idempotency keys, retry budgets, dead-letter handling, and a run event log.

Gate: a user can create a workspace, resume a failed graph run, and prove that a
second workspace cannot read its evidence in an integration test.

## Phase 2 — source and enrichment adapters

- Keep the Worker as the orchestrator; run Crawl4AI in an isolated non-root container with CPU, memory, URL, page-count, and time budgets.
- Keep Agent Reach session capabilities on a signed local Reach Runner. The runner returns normalized evidence and never uploads cookies.
- Add a search/enrichment provider behind an interface (`search`, `company`, `contact`, `verify`) with provider-specific rate limits and attribution.
- Store raw source documents in R2, normalized claims in Postgres, and embeddings only after a retention and deletion policy is approved.
- De-duplicate by normalized domain, contact hash, and provider/source timestamp; preserve provenance when claims conflict.

Gate: every lead field in the UI resolves to one or more source records, and a
provider outage produces a retryable run state rather than invented data.

## Phase 3 — outbound connectors and approvals

1. Add Gmail/Outlook OAuth using least-privilege scopes and encrypted refresh tokens.
2. Verify sender identity and domain authentication (SPF, DKIM, DMARC) before any campaign can be approved.
3. Add campaign approval snapshots: ICP version, audience query, template version, policy version, sender identity, and suppression snapshot.
4. Re-evaluate policy at send time; require idempotency keys and provider message IDs.
5. Process bounces, complaints, unsubscribe events, and inbound replies as signed webhooks.
6. Pause a campaign automatically on complaint or repeated delivery failures.

Gate: a test mailbox receives one approved message, duplicate retries create one
provider message, and an unsubscribe webhook suppresses every matching address.

## Phase 4 — response and voice workflows

- Resume the same LangGraph thread for inbound replies; classify intent, cite the knowledge base, and require human approval for a suggested reply.
- Permit AI voice only for consented contacts with a disclosed AI identity, approved script, recording/retention policy, and regional call-time rules.
- Use Twilio/Telnyx media streams through an isolated container; never place provider credentials in graph state.

Gate: positive, question, out-of-office, and opt-out fixtures produce the correct
state transition; an opt-out cannot reach a send node.

## Phase 5 — reliability, compliance, and launch

- Add OpenTelemetry traces, structured audit events, Sentry/error budgets, provider latency/error dashboards, and per-tenant quotas.
- Run load tests for queue backpressure, Workflow retries, Postgres connection limits, and R2 upload limits.
- Complete DPA/subprocessor inventory, regional retention/deletion jobs, export/delete APIs, consent records, and an incident-response drill.
- Upgrade the web deployment from the current static Pages export to the OpenNext Workers path when SSR/server actions are introduced; keep production Cloudflare resources in reviewed IaC and use manual environment approvals.

Launch gate: recovery objectives, security review, legal review, provider terms,
and the full end-to-end test matrix are signed off. Until then, the product is a
research-and-drafting pilot, not an autonomous sender.
