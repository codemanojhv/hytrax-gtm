# Autonomous GTM employee operations

## Responsibility split

Hytrax owns the work between approvals. The operator does not select an ICP,
build a prospect list, enter contacts, or write a sequence.

| Stage         | Hytrax does automatically                                                          | Operator decision                  |
| ------------- | ---------------------------------------------------------------------------------- | ---------------------------------- |
| Understand    | Read the company site, offer, proof, social links, and public contacts             | None                               |
| Plan          | Infer ICP, target roles, regions, search queries, offer, CTA, and sequence         | None                               |
| Discover      | Search for candidate companies and follow source-site relationship links           | None                               |
| Research      | Read company sites, score fit, attach evidence, and collect public business routes | None                               |
| Draft         | Prepare first touch and bounded follow-ups                                         | None                               |
| Campaign gate | Present the audience, accounts, evidence, exact message, and actions               | Approve or reject                  |
| Execute       | Re-check connector health, suppression, approval snapshot, and policy              | Connector authorization if missing |
| Listen        | Receive provider webhooks/replies, classify intent, suppress opt-outs              | Approve a material response/action |

## Durable state machine

```mermaid
stateDiagram-v2
  [*] --> Understand
  Understand --> Plan
  Plan --> Discover
  Discover --> Research
  Research --> Draft
  Draft --> CampaignApproval
  CampaignApproval --> Stopped: reject/cancel/timeout
  CampaignApproval --> ConnectorGate: approve
  ConnectorGate --> ConnectorApproval: mailbox missing
  ConnectorGate --> Execute: connector healthy
  ConnectorApproval --> ConnectorGate: authorization completed
  Execute --> Listen
  Listen --> Suppressed: opt-out/complaint
  Listen --> ReplyApproval: positive/question/material change
  ReplyApproval --> Execute: approve
  ReplyApproval --> Stopped: reject
```

Cloudflare Workflows owns execution and `waitForEvent`; D1 owns the control
plane and audit record. LangGraph owns the reasoning graph. Provider adapters
own only their narrow external capability.

## Approval packet contract

Every consequential proposal includes:

- inferred audience and target roles;
- selected accounts with fit score and evidence reason;
- count and status of public business contact routes;
- exact subject, body preview, and follow-up count;
- discovery provider and evidence count;
- planned actions and actions that remain blocked;
- connector, risk, role, expiry, and decision note.

Approvals are immutable decisions over a snapshot. If the recipient set,
message, sender, channel, policy, or material evidence changes, a new approval
must be created.

## Connector contract

Every connector implements manifest, authorization, health, and execute. It
must fail closed when configuration is absent. A production external action
also requires:

1. workspace-scoped OAuth and minimum scopes;
2. encrypted tokens outside D1 rows;
3. health check immediately before execution;
4. idempotency key and provider request/message ID;
5. signed webhooks with replay protection;
6. rate, bounce, complaint, and suppression handling;
7. an audit event for every proposed, blocked, attempted, and completed action.

## Cloudflare bindings

| Binding                      | Product    | Purpose                                                                      |
| ---------------------------- | ---------- | ---------------------------------------------------------------------------- |
| `DB`                         | D1         | Runs, approvals, prospects, connector health, messages, suppressions, events |
| `AI`                         | Workers AI | Structured ICP and sequence planning                                         |
| `WEB_SEARCH`                 | Web Search | Public company discovery                                                     |
| `GTM_EMPLOYEE_WORKFLOW`      | Workflows  | Durable autonomous employee and approval wait                                |
| `SITE_INTELLIGENCE_WORKFLOW` | Workflows  | Standalone site intelligence job                                             |

The current account token includes `websearch.run`, but the product endpoint
returns `account_disabled`. Hytrax records this as a blocker and uses eligible
external links on the source website as a bounded fallback. It never inserts
made-up accounts.

## Enabling real outreach

Do not use Cloudflare Email Sending for cold/marketing sequences; it is a
transactional email product. Use it only for system and approval notifications.
Install Gmail or Outlook for prospect communication, then complete:

- OAuth callback and workspace token storage;
- verified sender mailbox and reply address;
- send-time policy and suppression re-check;
- message idempotency and provider receipt storage;
- inbound reply/bounce/complaint webhook verification;
- reply classification, opt-out suppression, and next-action approval;
- authenticated operator sessions and role checks.

Until those gates pass, approved runs stop at `mailbox_not_connected` and no
outbound message is recorded as sent.

## Deployment and verification

```powershell
pnpm install --frozen-lockfile
pnpm --filter @hytrax/api exec wrangler types src/worker-configuration.d.ts
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @hytrax/api exec wrangler d1 migrations apply `
  hytrax-gtm-control-plane-dev --remote
pnpm --filter @hytrax/api run deploy

$env:NEXT_PUBLIC_API_URL = "https://hytrax-gtm-api-dev.manojhv13.workers.dev"
pnpm --filter @hytrax/web run build:static
pnpm --filter @hytrax/web exec wrangler pages deploy out `
  --project-name=hytrax-gtm-web-dev --branch=main --commit-dirty
```

Live gate:

1. `GET /health` returns `ok: true`.
2. `POST /v1/runs/gtm` with only `targetUrl` returns a Workflow instance ID.
3. D1 shows the run and audit event after a fresh Worker request.
4. Dashboard eventually shows an audience or an explicit discovery blocker.
5. Approving the packet changes the approval and resumes the Workflow.
6. With no mailbox connected, the run stops at the sender connector gate and
   reports zero external sends.
