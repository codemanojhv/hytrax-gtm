# Hytrax agentic GTM control plane

Hytrax is an evidence-first revenue operating system. The agent can do the
slow, reversible work autonomously (understanding a website, researching
accounts, comparing public signals, enriching a lead, and drafting a message),
but a human must approve consequential work (sending, CRM mutation, social
posting, calendar changes, voice calls, or policy exceptions).

## What the agent actually does

```mermaid
flowchart LR
  intake[Website or HTML export] --> understand[Understand site]
  understand --> research[Research graph]
  research --> score[ICP fit + evidence score]
  score --> enrich[Public social/contact enrichment]
  enrich --> draft[Personalized draft + follow-up plan]
  draft --> review{Approval boundary}
  review -->|reject or edit| revise[Revise or stop]
  review -->|approve| execute[Execute approved connector action]
  execute --> observe[Provider webhook / reply]
  observe --> triage[Reply and intent triage]
  triage --> review
```

The graph state contains normalized claims, evidence references, policy
decisions, and proposed actions. It does not contain OAuth refresh tokens,
browser cookies, or unbounded raw web pages. Every lead field shown in the UI
must resolve to at least one source record; an unknown value stays unknown.

## LangGraph and durable pause/resume

Each mission is a named graph run:

1. `intake`: validate the target, workspace, ICP version, and idempotency key.
2. `site_understanding`: fetch bounded public pages or process an HTML export;
   normalize headings, positioning, links, social profiles, and contact points.
3. `account_research`: use the Agent Reach adapter and approved search providers
   to collect public company and social evidence. Session cookies stay on the
   user-controlled Reach Runner.
4. `fit_scoring`: score against the approved ICP snapshot. The score is a
   ranking aid, never proof of identity or consent.
5. `message_drafting`: produce an email, social note, or follow-up proposal with
   evidence citations and an explicit reason for the recommendation.
6. `policy_gate`: evaluate suppression, consent, sender authentication,
   provider scope, rate limits, and the workspace autonomy mode.
7. `approval_interrupt`: persist the graph checkpoint and wait for a typed
   approval decision. An approval is bound to a hash of the exact audience,
   evidence snapshot, template, policy version, sender, and connector action.
8. `execute`: invoke only the approved adapter action with an idempotency key;
   re-check policy immediately before the provider call.
9. `observe_and_triage`: consume signed provider webhooks, classify replies,
   update suppression state, and open a new approval request for a suggested
   response.

In the local slice, the API control plane and dashboard prove this lifecycle
with an in-memory store. The production seam is the SQL migration in
`database/migrations/0002_control_plane.sql`: graph runs, approvals, connector
installations, run events, action attempts, policy versions, and secret
references become durable rows before multi-tenant launch.

## Autonomy modes

| Mode              | Agent may do without review                                             | Always gated                                                   |
| ----------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------- |
| Copilot           | Suggest research queries and drafts                                     | Every external action                                          |
| Approval required | Run read-only research, rank accounts, draft, classify replies          | Send, CRM write, social action, calendar, voice, policy change |
| Autonomous safe   | Read-only research, dedupe, suppression updates, internal notifications | Anything that contacts a person or changes an external system  |

The workspace policy is deny-by-default. A connector manifest can declare an
action as `autonomous_safe`, but the workspace policy can still force an
approval. High-risk actions require an owner/admin or a specifically assigned
reviewer; an approval cannot be reused after its snapshot or policy hash changes.

## Pluggable connector contract

Connectors implement one narrow adapter interface rather than leaking provider
SDKs into the graph:

```ts
type ConnectorAdapter = {
  manifest: Connector;
  authorize?: () => Promise<{
    authorizationUrl: string | null;
    setupInstructions?: string;
  }>;
  health: (context: ConnectorContext) => Promise<ConnectorResult>;
  execute: (
    action: ConnectorAction,
    context: ConnectorContext,
  ) => Promise<ConnectorResult>;
};
```

The registry currently advertises Agent Reach, Gmail, Outlook, HubSpot, Slack,
Calendar, and Voice. The local adapters deliberately return
`connector_not_configured` until OAuth, scopes, webhook verification, and a
health check exist. That makes the UI truthful: “connected” is a provider
health result, not a fake button state.

Every real connector must provide:

- least-privilege OAuth and encrypted `secret_ref` storage;
- capability declarations (`site_read`, `social_read`, `contact_enrich`,
  `email_send`, `email_receive`, `crm_write`, `calendar_write`,
  `notification`, `voice_call`);
- provider-specific rate limits, retries, timeout, and idempotency behavior;
- request and response redaction before audit logging;
- signed inbound webhook validation, replay protection, and unsubscribe/bounce
  handling;
- an adapter test fixture that proves a rejected or expired approval cannot
  reach `execute`.

## Dashboard surfaces

The command center is intentionally an operator console rather than a chat box:

- **Mission control**: start a research mission, show stage/progress, and show
  the exact approval boundary.
- **Approval queue**: evidence count, risk, connector, action preview, expiry,
  required role, and approve/reject/cancel decision note.
- **Research lab**: direct public-site reader, HTML import fallback, candidate
  research, ICP signals, and evidence-backed fit results.
- **Connectors**: capability, auth status, health, last sync, and authorize
  entry point. No credential values are rendered.
- **Activity log**: append-only run events, agent proposals, human decisions,
  connector gates, retries, and provider references.
- **Metrics**: researched accounts, high-fit accounts, pending approvals,
  positive replies, delivery/complaint rates, provider latency, and policy
  blocks. Metrics must be computed from durable events, not optimistic UI state.

## Safe email and follow-up lifecycle

1. Resolve a business contact from public evidence or an approved enrichment
   provider; preserve `unverified` until a verifier confirms it.
2. Check workspace suppression, global opt-out, country policy, and campaign
   eligibility.
3. Draft the first touch and follow-up sequence with source links, a human
   editable preview, and a send-time expiry.
4. Create one approval request per campaign snapshot (or per high-risk action,
   depending on policy). Never treat “draft created” as “send authorized.”
5. On approval, send through the connected mailbox with an idempotency key and
   store the provider message ID.
6. Receive replies, bounces, complaints, and unsubscribe events through signed
   webhooks. A complaint or opt-out immediately suppresses future sends.
7. Triage replies into positive, question, out-of-office, unsubscribe, and
   unknown. Generate a suggested response, then open a new approval request.

## Production gates

The local UI is a functional vertical slice, not a claim that provider actions
are live. Promote it in this order:

1. **Durability**: Postgres/Hyperdrive, LangGraph PostgresSaver, RLS tests,
   queue/workflow retries, and resumable checkpoints.
2. **Identity**: workspace authentication, membership roles, OAuth callbacks,
   encrypted secret references, and sender-domain verification.
3. **Research**: Agent Reach Runner boundary, crawler budgets, provider
   attribution, dedupe, conflict resolution, and evidence retention.
4. **Outbound**: Gmail/Outlook send + inbound webhooks, CRM write-back,
   notifications, and campaign pause on complaints.
5. **Governance**: audit export, deletion/retention controls, regional consent
   rules, quotas, security review, and incident recovery drills.

Do not call the system fully autonomous until the durable approval interrupt,
send-time policy re-check, idempotent provider call, signed inbound webhook,
and cross-workspace isolation tests are green.
