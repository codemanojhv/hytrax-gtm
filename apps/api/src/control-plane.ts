import {
  approvalDecisionRequestSchema,
  dashboardSnapshotSchema,
  gtmRunRequestSchema,
  type ActivityEvent,
  type ApprovalRequest,
  type Connector,
  type DashboardSnapshot,
  type GtmRun,
  type GtmRunRequest,
} from "@hytrax/contracts";
import { createDefaultConnectorRegistry } from "@hytrax/connectors";

const workspaceId = "demo-workspace";
const workspaceName = "Hytrax GTM / Rehai";
const registry = createDefaultConnectorRegistry();

function iso(offsetMinutes = 0): string {
  return new Date(Date.now() + offsetMinutes * 60_000).toISOString();
}

function connectorManifest(
  id: string,
  override: Partial<Connector> = {},
): Connector {
  const adapter = registry.create(id);
  return {
    ...adapter.manifest,
    ...override,
  };
}

const connectors: Connector[] = [
  connectorManifest("agent-reach", {
    status: "connected",
    lastSyncAt: iso(-18),
    healthMessage:
      "Public research runner healthy · last evidence 18 minutes ago.",
  }),
  connectorManifest("gmail", {
    status: "needs_auth",
    healthMessage: "Connect a sender mailbox before any message can be sent.",
  }),
  connectorManifest("outlook", {
    status: "planned",
    healthMessage:
      "Available after Microsoft OAuth is configured for this workspace.",
  }),
  connectorManifest("hubspot", {
    status: "needs_auth",
    healthMessage: "Connect CRM write-back to sync approved account activity.",
  }),
  connectorManifest("slack", {
    status: "needs_auth",
    healthMessage: "Connect Slack to receive approval and run notifications.",
  }),
  connectorManifest("calendar", {
    status: "planned",
    healthMessage:
      "Meeting booking stays disabled until a calendar is connected.",
  }),
  connectorManifest("voice", {
    status: "disabled",
    approvalMode: "approval_required",
    healthMessage:
      "Voice is disabled until consent, disclosure, and regional policies are configured.",
  }),
];

const approvals: ApprovalRequest[] = [
  {
    id: "approval-rehai-launch",
    workspaceId,
    kind: "campaign_launch",
    title: "Approve the Rehai founder campaign",
    summary:
      "12 evidence-backed accounts are ready for a reviewed email sequence. No messages will send until a mailbox is connected and this approval is recorded.",
    risk: "high",
    status: "pending",
    requestedBy: "Signal agent",
    requestedAt: iso(-34),
    expiresAt: iso(7 * 24 * 60),
    requiredRole: "reviewer",
    connectorId: "gmail",
    actionPreview:
      "Create 12 personalized drafts · schedule 0 sends · write 0 CRM records",
    evidenceCount: 38,
    decisionNote: null,
  },
  {
    id: "approval-hubspot-writeback",
    workspaceId,
    kind: "crm_write",
    title: "Allow approved research to write to HubSpot",
    summary:
      "The agent wants to create or update account records with source links and fit reasons. Connector authorization is still required.",
    risk: "medium",
    status: "pending",
    requestedBy: "Research agent",
    requestedAt: iso(-96),
    expiresAt: iso(3 * 24 * 60),
    requiredRole: "admin",
    connectorId: "hubspot",
    actionPreview:
      "Upsert 12 accounts · attach 38 evidence links · no lifecycle stage changes",
    evidenceCount: 38,
    decisionNote: null,
  },
];

const runs: GtmRun[] = [
  {
    id: "run-rehai-research",
    workspaceId,
    name: "Rehai neurological recovery signal sweep",
    goal: "Find high-fit rehabilitation partners and prepare grounded first-touch drafts.",
    targetUrl: "https://rehai.rarestar.studio",
    status: "waiting_approval",
    stage: "approval",
    progress: 68,
    approvalId: "approval-rehai-launch",
    createdAt: iso(-42),
    updatedAt: iso(-4),
  },
  {
    id: "run-demo-complete",
    workspaceId,
    name: "Example Domain validation run",
    goal: "Validate site extraction and policy gates.",
    targetUrl: "https://example.com",
    status: "completed",
    stage: "done",
    progress: 100,
    approvalId: null,
    createdAt: iso(-180),
    updatedAt: iso(-160),
  },
];

const activity: ActivityEvent[] = [
  {
    id: "activity-1",
    createdAt: iso(-4),
    actor: "agent",
    kind: "approval_requested",
    title: "Approval requested",
    detail:
      "Rehai campaign is waiting for a reviewer before any outbound action.",
    status: "warning",
  },
  {
    id: "activity-2",
    createdAt: iso(-18),
    actor: "connector",
    kind: "research_sync",
    title: "Agent Reach returned fresh evidence",
    detail:
      "38 source claims were normalized with provenance and confidence scores.",
    status: "success",
  },
  {
    id: "activity-3",
    createdAt: iso(-34),
    actor: "system",
    kind: "connector_gate",
    title: "Gmail send gate held",
    detail: "No mailbox is connected, so the send node cannot execute.",
    status: "blocked",
  },
  {
    id: "activity-4",
    createdAt: iso(-68),
    actor: "agent",
    kind: "draft_created",
    title: "12 drafts grounded",
    detail:
      "Each draft carries evidence links and a deterministic policy decision.",
    status: "success",
  },
];

function metricValues() {
  return [
    {
      key: "accounts",
      label: "Accounts researched",
      value: "184",
      detail: "+31 this week",
      tone: "lime" as const,
    },
    {
      key: "qualified",
      label: "High-fit accounts",
      value: "42",
      detail: "23% of researched",
      tone: "blue" as const,
    },
    {
      key: "approvals",
      label: "Waiting for approval",
      value: String(
        approvals.filter((approval) => approval.status === "pending").length,
      ),
      detail: "Nothing sends automatically",
      tone: "amber" as const,
    },
    {
      key: "reply",
      label: "Positive reply rate",
      value: "18.6%",
      detail: "Evidence-backed pilot",
      tone: "rose" as const,
    },
  ];
}

export function getDashboard(): DashboardSnapshot {
  return dashboardSnapshotSchema.parse({
    workspaceId,
    workspaceName,
    autonomyMode: "approval_required",
    metrics: metricValues(),
    approvals: [...approvals].sort((a, b) =>
      b.requestedAt.localeCompare(a.requestedAt),
    ),
    connectors,
    runs: [...runs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    activity: [...activity].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    ),
    generatedAt: new Date().toISOString(),
  });
}

export function decideApproval(
  approvalId: string,
  input: unknown,
): { approval: ApprovalRequest; run?: GtmRun } {
  const decision = approvalDecisionRequestSchema.parse(input);
  const approval = approvals.find((candidate) => candidate.id === approvalId);
  if (!approval) throw new Error("Approval request not found");
  if (approval.status !== "pending") {
    throw new Error(`Approval is already ${approval.status}`);
  }
  approval.status =
    decision.decision === "approve"
      ? "approved"
      : decision.decision === "reject"
        ? "rejected"
        : "cancelled";
  approval.decisionNote = decision.note || null;

  const relatedRun = runs.find((run) => run.approvalId === approval.id);
  if (relatedRun) {
    relatedRun.updatedAt = new Date().toISOString();
    if (approval.status === "approved") {
      relatedRun.status = "completed";
      relatedRun.stage = "done";
      relatedRun.progress = 100;
      relatedRun.approvalId = null;
      activity.unshift({
        id: crypto.randomUUID(),
        createdAt: relatedRun.updatedAt,
        actor: "human",
        kind: "approval_granted",
        title: "Campaign plan approved",
        detail:
          "The agent completed the dry-run execution plan. Sending remains gated until the configured connector is authenticated.",
        status: "success",
      });
    } else {
      relatedRun.status = "cancelled";
      relatedRun.stage = "done";
      relatedRun.progress = 100;
      activity.unshift({
        id: crypto.randomUUID(),
        createdAt: relatedRun.updatedAt,
        actor: "human",
        kind: "approval_rejected",
        title: "Campaign plan rejected",
        detail:
          decision.note || "The run was stopped before any connector action.",
        status: "blocked",
      });
    }
  }
  return { approval, run: relatedRun };
}

export function launchGtmRun(input: GtmRunRequest): {
  run: GtmRun;
  approval: ApprovalRequest;
} {
  const parsed = gtmRunRequestSchema.parse(input);
  const now = new Date().toISOString();
  const runId = crypto.randomUUID();
  const approvalId = crypto.randomUUID();
  const run: GtmRun = {
    id: runId,
    workspaceId,
    name: parsed.name,
    goal: parsed.goal,
    targetUrl: parsed.targetUrl,
    status: "waiting_approval",
    stage: "approval",
    progress: 68,
    approvalId,
    createdAt: now,
    updatedAt: now,
  };
  const approval: ApprovalRequest = {
    id: approvalId,
    workspaceId,
    kind: "campaign_launch",
    title: `Approve ${parsed.name}`,
    summary:
      "The agent will research the public target, score candidates, and prepare drafts. Sending and CRM writes remain approval-gated.",
    risk: "high",
    status: "pending",
    requestedBy: "Signal agent",
    requestedAt: now,
    expiresAt: iso(7 * 24 * 60),
    requiredRole: "reviewer",
    connectorId: "gmail",
    actionPreview:
      "Research → score → draft → wait for approval → execute only approved connector actions",
    evidenceCount: 0,
    decisionNote: null,
  };
  runs.unshift(run);
  approvals.unshift(approval);
  activity.unshift({
    id: crypto.randomUUID(),
    createdAt: now,
    actor: "agent",
    kind: "run_created",
    title: "New GTM mission queued",
    detail: `${parsed.name} is waiting at the approval boundary before outbound execution.`,
    status: "warning",
  });
  return { run, approval };
}

export async function authorizeConnector(connectorId: string) {
  const connector = connectors.find((item) => item.id === connectorId);
  if (!connector) throw new Error("Connector not found");
  const adapter = registry.create(connectorId);
  const authorization = await adapter.authorize?.();
  activity.unshift({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    actor: "human",
    kind: "connector_auth_requested",
    title: `${connector.name} authorization started`,
    detail:
      "The connector remains blocked until OAuth completes and a health check passes.",
    status: "warning",
  });
  return {
    connector,
    status: "authorization_required" as const,
    authorizationUrl: authorization?.authorizationUrl ?? null,
  };
}

export function getConnectors(): Connector[] {
  return [...connectors];
}

export function getApprovals(): ApprovalRequest[] {
  return [...approvals];
}
