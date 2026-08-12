import {
  approvalDecisionRequestSchema,
  dashboardSnapshotSchema,
  gtmRunRequestSchema,
  type ActivityEvent,
  type ApprovalRequest,
  type AutonomousGtmPlan,
  type Connector,
  type DashboardSnapshot,
  type GtmRun,
  type GtmRunRequest,
  type ProspectMatch,
} from "@hytrax/contracts";
import { createDefaultConnectorRegistry } from "@hytrax/connectors";

export type ControlPlaneEnv = {
  DB?: D1Database;
  GTM_EMPLOYEE_WORKFLOW?: Workflow;
};

const workspaceId = "demo-workspace";
const workspaceName = "Hytrax GTM / Autonomous employee";
const registry = createDefaultConnectorRegistry();

function iso(offsetMinutes = 0): string {
  return new Date(Date.now() + offsetMinutes * 60_000).toISOString();
}

function connectorManifest(
  id: string,
  override: Partial<Connector> = {},
): Connector {
  const adapter = registry.create(id);
  return { ...adapter.manifest, ...override };
}

const connectorDefaults: Connector[] = [
  connectorManifest("agent-reach", {
    status: "connected",
    healthMessage:
      "Public website and social evidence research is enabled; session-bound work remains isolated.",
  }),
  connectorManifest("gmail", {
    status: "needs_auth",
    healthMessage:
      "Connect a sender mailbox before an approved message can leave Hytrax.",
  }),
  connectorManifest("outlook", {
    status: "planned",
    healthMessage:
      "Microsoft OAuth adapter is ready to be installed per workspace.",
  }),
  connectorManifest("hubspot", {
    status: "needs_auth",
    healthMessage: "CRM write-back is approval-gated and requires OAuth.",
  }),
  connectorManifest("slack", {
    status: "needs_auth",
    healthMessage: "Approval notifications require a workspace connection.",
  }),
  connectorManifest("calendar", {
    status: "planned",
    healthMessage:
      "Meeting booking remains blocked until calendar authorization.",
  }),
  connectorManifest("voice", {
    status: "disabled",
    healthMessage:
      "Voice remains disabled until consent, disclosure, and regional policy are configured.",
  }),
];

const memory = {
  runs: [] as GtmRun[],
  approvals: [] as ApprovalRequest[],
  activity: [] as ActivityEvent[],
  connectors: connectorDefaults.map((connector) => ({ ...connector })),
};

function parsePacket(value: unknown): ApprovalRequest["packet"] {
  if (!value) return undefined;
  try {
    return (
      typeof value === "string" ? JSON.parse(value) : value
    ) as ApprovalRequest["packet"];
  } catch {
    return undefined;
  }
}

function rowToRun(row: Record<string, unknown>): GtmRun {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    name: String(row.name),
    goal: String(row.goal),
    targetUrl: String(row.target_url),
    status: row.status as GtmRun["status"],
    stage: row.stage as GtmRun["stage"],
    progress: Number(row.progress),
    approvalId: row.approval_id ? String(row.approval_id) : null,
    workflowInstanceId: row.workflow_instance_id
      ? String(row.workflow_instance_id)
      : null,
    audienceSummary: row.audience_summary ? String(row.audience_summary) : null,
    selectedAccountCount: Number(row.selected_account_count || 0),
    selectedContactCount: Number(row.selected_contact_count || 0),
    lastBlocker: row.last_blocker ? String(row.last_blocker) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function rowToApproval(row: Record<string, unknown>): ApprovalRequest {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    kind: row.kind as ApprovalRequest["kind"],
    title: String(row.title),
    summary: String(row.summary),
    risk: row.risk as ApprovalRequest["risk"],
    status: row.status as ApprovalRequest["status"],
    requestedBy: String(row.requested_by),
    requestedAt: String(row.requested_at),
    expiresAt: String(row.expires_at),
    requiredRole: row.required_role as ApprovalRequest["requiredRole"],
    connectorId: row.connector_id ? String(row.connector_id) : null,
    actionPreview: String(row.action_preview),
    evidenceCount: Number(row.evidence_count || 0),
    decisionNote: row.decision_note ? String(row.decision_note) : null,
    packet: parsePacket(row.packet_json),
  };
}

async function initialize(db: D1Database): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      "INSERT OR IGNORE INTO workspaces (id, name, autonomy_mode, created_at, updated_at) VALUES (?, ?, 'approval_required', ?, ?)",
    )
    .bind(workspaceId, workspaceName, now, now)
    .run();
  for (const connector of connectorDefaults) {
    await db
      .prepare(
        "INSERT OR IGNORE INTO connector_installations (id, workspace_id, connector_id, status, last_sync_at, health_message, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        `${workspaceId}:${connector.id}`,
        workspaceId,
        connector.id,
        connector.status,
        connector.lastSyncAt,
        connector.healthMessage,
        now,
      )
      .run();
  }
}

function metrics(runs: GtmRun[], approvals: ApprovalRequest[]) {
  const accounts = runs.reduce(
    (total, run) => total + run.selectedAccountCount,
    0,
  );
  const contacts = runs.reduce(
    (total, run) => total + run.selectedContactCount,
    0,
  );
  return [
    {
      key: "accounts",
      label: "Accounts selected",
      value: String(accounts),
      detail: "Chosen by the employee",
      tone: "lime" as const,
    },
    {
      key: "qualified",
      label: "Contacts evidenced",
      value: String(contacts),
      detail: "Public business channels only",
      tone: "blue" as const,
    },
    {
      key: "approvals",
      label: "Your decisions",
      value: String(
        approvals.filter((item) => item.status === "pending").length,
      ),
      detail: "One click resumes work",
      tone: "amber" as const,
    },
    {
      key: "reply",
      label: "External sends",
      value: "0",
      detail: "Blocked until mailbox OAuth",
      tone: "rose" as const,
    },
  ];
}

export async function getDashboard(
  env: ControlPlaneEnv = {},
): Promise<DashboardSnapshot> {
  if (!env.DB) {
    return dashboardSnapshotSchema.parse({
      workspaceId,
      workspaceName,
      autonomyMode: "approval_required",
      metrics: metrics(memory.runs, memory.approvals),
      approvals: memory.approvals,
      connectors: memory.connectors,
      runs: memory.runs,
      activity: memory.activity,
      generatedAt: new Date().toISOString(),
    });
  }
  await initialize(env.DB);
  const [runRows, approvalRows, eventRows, connectorRows] = await Promise.all([
    env.DB.prepare(
      "SELECT * FROM gtm_runs WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 50",
    )
      .bind(workspaceId)
      .all(),
    env.DB.prepare(
      "SELECT * FROM approval_requests WHERE workspace_id = ? ORDER BY requested_at DESC LIMIT 100",
    )
      .bind(workspaceId)
      .all(),
    env.DB.prepare(
      "SELECT * FROM run_events WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 100",
    )
      .bind(workspaceId)
      .all(),
    env.DB.prepare(
      "SELECT * FROM connector_installations WHERE workspace_id = ?",
    )
      .bind(workspaceId)
      .all(),
  ]);
  const runs = runRows.results.map((row) => rowToRun(row));
  const approvals = approvalRows.results.map((row) => rowToApproval(row));
  const installed = new Map(
    connectorRows.results.map((row) => [String(row.connector_id), row]),
  );
  const connectors = connectorDefaults.map((base) => {
    const row = installed.get(base.id);
    return row
      ? {
          ...base,
          status: row.status as Connector["status"],
          lastSyncAt: row.last_sync_at ? String(row.last_sync_at) : null,
          healthMessage: String(row.health_message),
        }
      : base;
  });
  const activity: ActivityEvent[] = eventRows.results.map((row) => ({
    id: String(row.id),
    createdAt: String(row.created_at),
    actor: row.actor as ActivityEvent["actor"],
    kind: String(row.kind),
    title: String(row.title),
    detail: String(row.detail),
    status: row.status as ActivityEvent["status"],
  }));
  return dashboardSnapshotSchema.parse({
    workspaceId,
    workspaceName,
    autonomyMode: "approval_required",
    metrics: metrics(runs, approvals),
    approvals,
    connectors,
    runs,
    activity,
    generatedAt: new Date().toISOString(),
  });
}

export async function launchGtmRun(
  env: ControlPlaneEnv = {},
  input: GtmRunRequest,
): Promise<{ run: GtmRun; workflowInstanceId: string | null }> {
  const parsed = gtmRunRequestSchema.parse(input);
  const now = new Date().toISOString();
  const runId = crypto.randomUUID();
  const hostname = new URL(parsed.targetUrl).hostname.replace(/^www\./, "");
  const name = parsed.name || `${hostname} autonomous GTM employee`;
  const goal =
    parsed.goal ||
    "Find the most likely business customers, prepare grounded outreach, and ask me only for consequential approvals.";
  const run: GtmRun = {
    id: runId,
    workspaceId,
    name,
    goal,
    targetUrl: parsed.targetUrl,
    status: env.GTM_EMPLOYEE_WORKFLOW ? "queued" : "running",
    stage: "understand",
    progress: 5,
    approvalId: null,
    workflowInstanceId: runId,
    audienceSummary: null,
    selectedAccountCount: 0,
    selectedContactCount: 0,
    lastBlocker: null,
    createdAt: now,
    updatedAt: now,
  };
  if (env.DB) {
    await initialize(env.DB);
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO gtm_runs (id, workspace_id, workflow_instance_id, name, goal, target_url, status, stage, progress, approval_id, audience_summary, selected_account_count, selected_contact_count, last_blocker, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, 0, NULL, ?, ?)",
      ).bind(
        runId,
        workspaceId,
        runId,
        name,
        goal,
        parsed.targetUrl,
        run.status,
        run.stage,
        run.progress,
        now,
        now,
      ),
      env.DB.prepare(
        "INSERT INTO run_events (id, workspace_id, run_id, actor, kind, title, detail, status, created_at) VALUES (?, ?, ?, 'agent', 'run_created', 'Autonomous GTM employee started', ?, 'info', ?)",
      ).bind(
        crypto.randomUUID(),
        workspaceId,
        runId,
        `Hytrax will infer the audience and select prospects from ${parsed.targetUrl}; no manual target list is required.`,
        now,
      ),
    ]);
  } else {
    memory.runs.unshift(run);
    memory.activity.unshift({
      id: crypto.randomUUID(),
      createdAt: now,
      actor: "agent",
      kind: "run_created",
      title: "Autonomous GTM employee started",
      detail:
        "The employee will infer the audience and choose prospects before asking for approval.",
      status: "info",
    });
  }
  if (env.GTM_EMPLOYEE_WORKFLOW) {
    await env.GTM_EMPLOYEE_WORKFLOW.create({
      id: runId,
      params: { runId, workspaceId, targetUrl: parsed.targetUrl, name, goal },
    });
  }
  return { run, workflowInstanceId: env.GTM_EMPLOYEE_WORKFLOW ? runId : null };
}

export async function decideApproval(
  env: ControlPlaneEnv = {},
  approvalId: string,
  input: unknown,
): Promise<{
  approval: ApprovalRequest;
  run?: GtmRun;
  workflowStatus?: string;
}> {
  const decision = approvalDecisionRequestSchema.parse(input);
  if (!env.DB) {
    const approval = memory.approvals.find((item) => item.id === approvalId);
    if (!approval) throw new Error("Approval request not found");
    approval.status =
      decision.decision === "approve"
        ? "approved"
        : decision.decision === "reject"
          ? "rejected"
          : "cancelled";
    approval.decisionNote = decision.note || null;
    return { approval };
  }
  const row = await env.DB.prepare(
    "SELECT a.*, r.workflow_instance_id FROM approval_requests a LEFT JOIN gtm_runs r ON r.id = a.run_id WHERE a.id = ?",
  )
    .bind(approvalId)
    .first<Record<string, unknown>>();
  if (!row) throw new Error("Approval request not found");
  if (row.status !== "pending")
    throw new Error(`Approval is already ${String(row.status)}`);
  const status =
    decision.decision === "approve"
      ? "approved"
      : decision.decision === "reject"
        ? "rejected"
        : "cancelled";
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE approval_requests SET status = ?, decision_note = ?, decided_at = ? WHERE id = ? AND status = 'pending'",
    ).bind(status, decision.note || null, now, approvalId),
    env.DB.prepare(
      "INSERT INTO run_events (id, workspace_id, run_id, actor, kind, title, detail, status, created_at) VALUES (?, ?, ?, 'human', ?, ?, ?, ?, ?)",
    ).bind(
      crypto.randomUUID(),
      workspaceId,
      row.run_id,
      status === "approved" ? "approval_granted" : "approval_rejected",
      status === "approved" ? "Action approved" : "Action stopped",
      decision.note || `The operator ${status} the proposed action.`,
      status === "approved" ? "success" : "blocked",
      now,
    ),
  ]);
  let workflowStatus: string | undefined;
  const instanceId = row.workflow_instance_id
    ? String(row.workflow_instance_id)
    : null;
  if (instanceId && env.GTM_EMPLOYEE_WORKFLOW) {
    const instance = await env.GTM_EMPLOYEE_WORKFLOW.get(instanceId);
    await instance.sendEvent({
      type: "approval-decision",
      payload: { approvalId, decision: status, note: decision.note },
    });
    workflowStatus = (await instance.status()).status;
  }
  const approval = rowToApproval({
    ...row,
    status,
    decision_note: decision.note || null,
  });
  const runRow = row.run_id
    ? await env.DB.prepare("SELECT * FROM gtm_runs WHERE id = ?")
        .bind(row.run_id)
        .first<Record<string, unknown>>()
    : null;
  return {
    approval,
    run: runRow ? rowToRun(runRow) : undefined,
    workflowStatus,
  };
}

export async function ingestInboundReply(
  env: ControlPlaneEnv,
  input: {
    recipientEmail: string;
    recipientName?: string;
    recipientCompany: string;
    replyText: string;
    senderName: string;
    senderCompany: string;
    runId?: string;
    providerMessageId?: string;
  },
  triage: {
    replyId: string;
    intent: string;
    recommendedAction: string;
    unsubscribeDetected: boolean;
    suggestedReply: string | null;
    requiresHumanReview: boolean;
  },
): Promise<{ triage: typeof triage; approvalId: string | null }> {
  if (!env.DB) return { triage, approvalId: null };
  await initialize(env.DB);
  const now = new Date().toISOString();
  const runId = input.runId || null;
  const messageId = crypto.randomUUID();
  const statements = [
    env.DB.prepare(
      "INSERT INTO messages (id, workspace_id, run_id, connector_id, direction, recipient, subject, body, status, provider_message_id, created_at, updated_at) VALUES (?, ?, ?, 'gmail', 'inbound', ?, 'Inbound reply', ?, 'received', ?, ?, ?)",
    ).bind(
      messageId,
      workspaceId,
      runId,
      input.recipientEmail,
      input.replyText,
      input.providerMessageId || null,
      now,
      now,
    ),
    env.DB.prepare(
      "INSERT INTO run_events (id, workspace_id, run_id, actor, kind, title, detail, status, created_at) VALUES (?, ?, ?, 'connector', 'reply_received', 'Inbound reply classified', ?, ?, ?)",
    ).bind(
      crypto.randomUUID(),
      workspaceId,
      runId,
      `${input.recipientEmail}: ${triage.intent} → ${triage.recommendedAction}`,
      triage.unsubscribeDetected ? "blocked" : "info",
      now,
    ),
  ];
  let approvalId: string | null = null;
  if (triage.unsubscribeDetected) {
    statements.push(
      env.DB.prepare(
        "INSERT OR REPLACE INTO suppressions (workspace_id, contact_value, reason, created_at) VALUES (?, ?, 'recipient_opt_out', ?)",
      ).bind(workspaceId, input.recipientEmail.toLowerCase(), now),
    );
  } else if (triage.suggestedReply && triage.requiresHumanReview) {
    approvalId = crypto.randomUUID();
    statements.push(
      env.DB.prepare(
        "INSERT INTO approval_requests (id, workspace_id, run_id, kind, title, summary, risk, status, requested_by, requested_at, expires_at, required_role, connector_id, action_preview, evidence_count, packet_json) VALUES (?, ?, ?, 'message_send', ?, ?, 'high', 'pending', 'Reply agent', ?, ?, 'reviewer', 'gmail', 'Send one grounded reply · no follow-up until provider receipt', 1, ?)",
      ).bind(
        approvalId,
        workspaceId,
        runId,
        `Approve reply to ${input.recipientCompany}`,
        `Hytrax classified the response as ${triage.intent} and prepared the next reply.`,
        now,
        iso(24 * 60),
        JSON.stringify({
          audience: `Existing conversation with ${input.recipientCompany}`,
          whyNow: [`Inbound intent: ${triage.intent}`],
          targetRoles: [],
          regions: [],
          selectedAccounts: [],
          subject: "Re: prior conversation",
          messagePreview: triage.suggestedReply,
          followUpCount: 0,
          plannedActions: ["Send this reply through the connected mailbox"],
          blockedActions: ["No automatic send", "No reply after opt-out"],
          discoveryProvider: "inbound mailbox webhook",
        }),
      ),
    );
  }
  await env.DB.batch(statements);
  return { triage, approvalId };
}

export async function authorizeConnector(
  env: ControlPlaneEnv,
  connectorId: string,
) {
  const connector = connectorDefaults.find((item) => item.id === connectorId);
  if (!connector) throw new Error("Connector not found");
  const adapter = registry.create(connectorId);
  const authorization = await adapter.authorize?.();
  if (env.DB) {
    await initialize(env.DB);
    await env.DB.prepare(
      "INSERT INTO run_events (id, workspace_id, actor, kind, title, detail, status, created_at) VALUES (?, ?, 'human', 'connector_auth_requested', ?, 'OAuth must complete and health must pass before execution.', 'warning', ?)",
    )
      .bind(
        crypto.randomUUID(),
        workspaceId,
        `${connector.name} authorization requested`,
        new Date().toISOString(),
      )
      .run();
  }
  return {
    connector,
    status: "authorization_required" as const,
    authorizationUrl: authorization?.authorizationUrl ?? null,
  };
}

export async function getConnectors(
  env: ControlPlaneEnv,
): Promise<Connector[]> {
  return (await getDashboard(env)).connectors;
}

export async function getApprovals(
  env: ControlPlaneEnv,
): Promise<ApprovalRequest[]> {
  return (await getDashboard(env)).approvals;
}

export async function persistApprovalPacket(
  db: D1Database,
  input: {
    runId: string;
    plan: AutonomousGtmPlan;
    matches: ProspectMatch[];
    discoveryProvider: string;
  },
): Promise<string> {
  const approvalId = crypto.randomUUID();
  const now = new Date().toISOString();
  const contacts = input.matches.reduce(
    (total, match) => total + match.contactPoints.length,
    0,
  );
  const packet: NonNullable<ApprovalRequest["packet"]> = {
    audience: input.plan.audience,
    whyNow: input.plan.whyNow,
    targetRoles: input.plan.icp.targetRoles,
    regions: input.plan.icp.regions,
    selectedAccounts: input.matches.slice(0, 12).map((match) => ({
      companyName: match.companyName || new URL(match.companyUrl).hostname,
      companyUrl: match.companyUrl,
      fitScore: match.fitScore,
      fitReasons: match.fitReasons,
      contactCount: match.contactPoints.length,
    })),
    subject: input.plan.subject,
    messagePreview: input.plan.messagePreview,
    followUpCount: 2,
    plannedActions: [
      "Create evidence-grounded drafts",
      "Send only through an authenticated mailbox",
      "Monitor replies and stop on opt-out",
      "Ask again before any materially changed action",
    ],
    blockedActions: [
      "No private-profile scraping",
      "No unverifiable personal data",
      "No send without mailbox OAuth",
      "No voice or social posting",
    ],
    discoveryProvider: input.discoveryProvider,
  };
  const evidenceCount = input.matches.reduce(
    (total, match) =>
      total +
      match.site.evidence.length +
      match.contactPoints.reduce(
        (count, contact) => count + contact.evidence.length,
        0,
      ),
    0,
  );
  await db.batch([
    db
      .prepare(
        "INSERT INTO approval_requests (id, workspace_id, run_id, kind, title, summary, risk, status, requested_by, requested_at, expires_at, required_role, connector_id, action_preview, evidence_count, packet_json) VALUES (?, ?, ?, 'campaign_launch', ?, ?, 'high', 'pending', 'Autonomous GTM employee', ?, ?, 'reviewer', 'gmail', ?, ?, ?)",
      )
      .bind(
        approvalId,
        workspaceId,
        input.runId,
        `Approve ${input.matches.length} selected accounts and outreach plan`,
        `Hytrax inferred the audience, researched public evidence, chose ${input.matches.length} accounts, found ${contacts} public business contact points, and prepared the sequence.`,
        now,
        iso(7 * 24 * 60),
        `${input.matches.length} accounts · ${contacts} contacts · 1 first-touch · 2 follow-ups`,
        evidenceCount,
        JSON.stringify(packet),
      ),
    db
      .prepare(
        "UPDATE gtm_runs SET status = 'waiting_approval', stage = 'approval', progress = 70, approval_id = ?, audience_summary = ?, selected_account_count = ?, selected_contact_count = ?, last_blocker = NULL, updated_at = ? WHERE id = ?",
      )
      .bind(
        approvalId,
        input.plan.audience,
        input.matches.length,
        contacts,
        now,
        input.runId,
      ),
    db
      .prepare(
        "INSERT INTO run_events (id, workspace_id, run_id, actor, kind, title, detail, status, created_at) VALUES (?, ?, ?, 'agent', 'approval_requested', 'Research complete — your decision is ready', ?, 'warning', ?)",
      )
      .bind(
        crypto.randomUUID(),
        workspaceId,
        input.runId,
        `${input.matches.length} accounts selected autonomously from ${input.discoveryProvider}. Review the evidence and approve or reject the complete next action.`,
        now,
      ),
  ]);
  for (const match of input.matches.slice(0, 25)) {
    await db
      .prepare(
        "INSERT INTO prospects (id, workspace_id, run_id, company_name, company_url, fit_score, fit_reasons_json, contact_points_json, evidence_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        crypto.randomUUID(),
        workspaceId,
        input.runId,
        match.companyName || new URL(match.companyUrl).hostname,
        match.companyUrl,
        match.fitScore,
        JSON.stringify(match.fitReasons),
        JSON.stringify(match.contactPoints),
        JSON.stringify(match.site.evidence),
        now,
      )
      .run();
  }
  return approvalId;
}
