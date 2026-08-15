import {
  approvalDecisionRequestSchema,
  connectorConfigureRequestSchema,
  dashboardSnapshotSchema,
  growthReportSchema,
  gtmRunRequestSchema,
  leadSummarySchema,
  missionEventSchema,
  readinessSnapshotSchema,
  type ActivityEvent,
  type ApprovalRequest,
  type AutonomousGtmPlan,
  type Connector,
  type DashboardSnapshot,
  type GrowthReport,
  type GtmRun,
  type GtmRunRequest,
  type LeadSummary,
  type MissionEvent,
  type ProspectMatch,
  type ReadinessSnapshot,
  type ReadinessCheck,
} from "@hytrax/contracts";
import { createDefaultConnectorRegistry } from "@hytrax/connectors";
import { createOutreachDraft } from "@hytrax/graph";

export type ControlPlaneEnv = {
  DB?: D1Database;
  GTM_EMPLOYEE_WORKFLOW?: Workflow;
  workspaceId?: string;
  workspaceName?: string;
  environment?: "development" | "staging" | "production";
  actorId?: string;
  actorRole?:
    "owner" | "admin" | "researcher" | "reviewer" | "sender" | "viewer";
  webhookSignatureValid?: boolean;
};

const defaultWorkspaceId = "demo-workspace";
const defaultWorkspaceName = "Hytrax GTM / Rehai";
const registry = createDefaultConnectorRegistry();

function workspaceFor(env: ControlPlaneEnv): string {
  return env.workspaceId || defaultWorkspaceId;
}

function workspaceNameFor(env: ControlPlaneEnv): string {
  return env.workspaceName || defaultWorkspaceName;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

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
    status: "needs_auth",
    healthMessage:
      "No Reach Runner is paired. Public research is available only through a configured provider; session-bound work stays local.",
  }),
  connectorManifest("exa", {
    status: "needs_auth",
    healthMessage:
      "Configure a workspace-owned Exa key before semantic discovery can run.",
  }),
  connectorManifest("apollo", {
    status: "needs_auth",
    healthMessage:
      "Configure Apollo only when account/contact enrichment is approved for this workspace.",
  }),
  connectorManifest("zerobounce", {
    status: "needs_auth",
    healthMessage:
      "Email verification is unavailable until a workspace-owned ZeroBounce key passes health checks.",
  }),
  connectorManifest("gmail", {
    status: "needs_auth",
    healthMessage:
      "Connect a sender mailbox before an approved message can leave Hytrax.",
  }),
  connectorManifest("outlook", {
    status: "needs_auth",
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
    status: "needs_auth",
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

async function initialize(
  db: D1Database,
  env: ControlPlaneEnv = {},
): Promise<void> {
  const now = new Date().toISOString();
  const workspaceId = workspaceFor(env);
  const workspaceName = workspaceNameFor(env);
  await db
    .prepare(
      "INSERT OR IGNORE INTO workspaces (id, name, autonomy_mode, created_at, updated_at) VALUES (?, ?, 'approval_required', ?, ?)",
    )
    .bind(workspaceId, workspaceName, now, now)
    .run();
  await db
    .prepare(
      "INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
    )
    .bind(
      workspaceId,
      env.actorId || "local-operator",
      env.actorRole || "owner",
      now,
    )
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
  const currentWorkspaceId = workspaceFor(env);
  const currentWorkspaceName = workspaceNameFor(env);
  if (!env.DB) {
    return dashboardSnapshotSchema.parse({
      workspaceId: currentWorkspaceId,
      workspaceName: currentWorkspaceName,
      autonomyMode: "approval_required",
      metrics: metrics(memory.runs, memory.approvals),
      approvals: memory.approvals,
      connectors: memory.connectors,
      runs: memory.runs,
      activity: memory.activity,
      generatedAt: new Date().toISOString(),
    });
  }
  await initialize(env.DB, env);
  const [runRows, approvalRows, eventRows, connectorRows] = await Promise.all([
    env.DB.prepare(
      "SELECT * FROM gtm_runs WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 50",
    )
      .bind(currentWorkspaceId)
      .all(),
    env.DB.prepare(
      "SELECT * FROM approval_requests WHERE workspace_id = ? ORDER BY requested_at DESC LIMIT 100",
    )
      .bind(currentWorkspaceId)
      .all(),
    env.DB.prepare(
      "SELECT * FROM run_events WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 100",
    )
      .bind(currentWorkspaceId)
      .all(),
    env.DB.prepare(
      "SELECT * FROM connector_installations WHERE workspace_id = ?",
    )
      .bind(currentWorkspaceId)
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
    workspaceId: currentWorkspaceId,
    workspaceName: currentWorkspaceName,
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
  const currentWorkspaceId = workspaceFor(env);
  const now = new Date().toISOString();
  const runId = crypto.randomUUID();
  const hostname = new URL(parsed.targetUrl).hostname.replace(/^www\./, "");
  const name = parsed.name || `${hostname} autonomous GTM employee`;
  const goal =
    parsed.goal ||
    "Find the most likely business customers, prepare grounded outreach, and ask me only for consequential approvals.";
  const run: GtmRun = {
    id: runId,
    workspaceId: currentWorkspaceId,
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
    await initialize(env.DB, env);
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO gtm_runs (id, workspace_id, workflow_instance_id, name, goal, target_url, status, stage, progress, approval_id, audience_summary, selected_account_count, selected_contact_count, last_blocker, regions_json, target_count, channels_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, 0, NULL, ?, ?, ?, ?, ?)",
      ).bind(
        runId,
        currentWorkspaceId,
        runId,
        name,
        goal,
        parsed.targetUrl,
        run.status,
        run.stage,
        run.progress,
        JSON.stringify(parsed.regions),
        parsed.targetCount,
        JSON.stringify(parsed.channels),
        now,
        now,
      ),
      env.DB.prepare(
        "INSERT INTO run_events (id, workspace_id, run_id, actor, kind, title, detail, status, created_at) VALUES (?, ?, ?, 'agent', 'run_created', 'Autonomous GTM employee started', ?, 'info', ?)",
      ).bind(
        crypto.randomUUID(),
        currentWorkspaceId,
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
      params: {
        runId,
        workspaceId: currentWorkspaceId,
        targetUrl: parsed.targetUrl,
        name,
        goal,
        regions: parsed.regions,
        targetCount: parsed.targetCount,
        channels: parsed.channels,
        allowRemoteProviders: env.environment !== "development",
        modelVersion:
          env.environment === "development"
            ? "deterministic-local-v1"
            : "workers-ai-structured-v1",
      },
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
  const currentWorkspaceId = workspaceFor(env);
  if (!env.DB) {
    const approval = memory.approvals.find(
      (item) =>
        item.id === approvalId && item.workspaceId === currentWorkspaceId,
    );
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
  await initialize(env.DB, env);
  const row = await env.DB.prepare(
    "SELECT a.*, r.workflow_instance_id FROM approval_requests a LEFT JOIN gtm_runs r ON r.id = a.run_id WHERE a.id = ? AND a.workspace_id = ?",
  )
    .bind(approvalId, currentWorkspaceId)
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
      "UPDATE approval_requests SET status = ?, decision_note = ?, decided_by = ?, decided_at = ? WHERE id = ? AND workspace_id = ? AND status = 'pending'",
    ).bind(
      status,
      decision.note || null,
      env.actorId || "local-operator",
      now,
      approvalId,
      currentWorkspaceId,
    ),
    env.DB.prepare(
      "INSERT INTO run_events (id, workspace_id, run_id, actor, kind, title, detail, status, created_at) VALUES (?, ?, ?, 'human', ?, ?, ?, ?, ?)",
    ).bind(
      crypto.randomUUID(),
      currentWorkspaceId,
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
    ? await env.DB.prepare(
        "SELECT * FROM gtm_runs WHERE id = ? AND workspace_id = ?",
      )
        .bind(row.run_id, currentWorkspaceId)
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
  const currentWorkspaceId = workspaceFor(env);
  await initialize(env.DB, env);
  const now = new Date().toISOString();
  const runId = input.runId || null;
  const payload = JSON.stringify(input);
  const payloadHash = await sha256Hex(payload);
  const providerEventId = `${currentWorkspaceId}:${input.providerMessageId || payloadHash}`;
  const existingEvent = await env.DB.prepare(
    "SELECT status FROM webhook_events WHERE provider = 'email' AND provider_event_id = ? LIMIT 1",
  )
    .bind(providerEventId)
    .first<Record<string, unknown>>();
  if (
    existingEvent &&
    ["processed", "ignored"].includes(String(existingEvent.status))
  ) {
    return { triage, approvalId: null };
  }
  if (!existingEvent) {
    const inserted = await env.DB.prepare(
      "INSERT OR IGNORE INTO webhook_events (id, workspace_id, provider, provider_event_id, signature_valid, payload_hash, payload_json, received_at, status) VALUES (?, ?, 'email', ?, ?, ?, ?, ?, 'received')",
    )
      .bind(
        crypto.randomUUID(),
        currentWorkspaceId,
        providerEventId,
        env.webhookSignatureValid ? 1 : 0,
        payloadHash,
        payload,
        now,
      )
      .run();
    if (!inserted.meta.changes) {
      const raced = await env.DB.prepare(
        "SELECT status FROM webhook_events WHERE provider = 'email' AND provider_event_id = ? LIMIT 1",
      )
        .bind(providerEventId)
        .first<Record<string, unknown>>();
      if (raced && ["processed", "ignored"].includes(String(raced.status))) {
        return { triage, approvalId: null };
      }
    }
  }
  if (input.providerMessageId) {
    const existing = await env.DB.prepare(
      "SELECT id FROM messages WHERE workspace_id = ? AND provider_message_id = ? LIMIT 1",
    )
      .bind(currentWorkspaceId, input.providerMessageId)
      .first();
    if (existing) {
      await env.DB.prepare(
        "UPDATE webhook_events SET status = 'processed', processed_at = ? WHERE provider = 'email' AND provider_event_id = ?",
      )
        .bind(now, providerEventId)
        .run();
      return { triage, approvalId: null };
    }
  }
  const messageId = crypto.randomUUID();
  const statements = [
    env.DB.prepare(
      "INSERT INTO messages (id, workspace_id, run_id, connector_id, direction, recipient, subject, body, status, provider_message_id, created_at, updated_at) VALUES (?, ?, ?, 'gmail', 'inbound', ?, 'Inbound reply', ?, 'received', ?, ?, ?)",
    ).bind(
      messageId,
      currentWorkspaceId,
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
      currentWorkspaceId,
      runId,
      `${input.recipientEmail}: ${triage.intent} → ${triage.recommendedAction}`,
      triage.unsubscribeDetected ? "blocked" : "info",
      now,
    ),
    env.DB.prepare(
      "UPDATE webhook_events SET status = 'processed', processed_at = ? WHERE provider = 'email' AND provider_event_id = ?",
    ).bind(now, providerEventId),
  ];
  let approvalId: string | null = null;
  if (triage.unsubscribeDetected) {
    statements.push(
      env.DB.prepare(
        "INSERT OR REPLACE INTO suppressions (workspace_id, contact_value, reason, created_at) VALUES (?, ?, 'recipient_opt_out', ?)",
      ).bind(currentWorkspaceId, input.recipientEmail.toLowerCase(), now),
    );
  } else if (triage.suggestedReply && triage.requiresHumanReview) {
    approvalId = crypto.randomUUID();
    statements.push(
      env.DB.prepare(
        "INSERT INTO approval_requests (id, workspace_id, run_id, kind, title, summary, risk, status, requested_by, requested_at, expires_at, required_role, connector_id, action_preview, evidence_count, packet_json) VALUES (?, ?, ?, 'message_send', ?, ?, 'high', 'pending', 'Reply agent', ?, ?, 'reviewer', 'gmail', 'Send one grounded reply · no follow-up until provider receipt', 1, ?)",
      ).bind(
        approvalId,
        currentWorkspaceId,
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
  const currentWorkspaceId = workspaceFor(env);
  const connector = connectorDefaults.find((item) => item.id === connectorId);
  if (!connector) throw new Error("Connector not found");
  const adapter = registry.create(connectorId);
  const authorization = await adapter.authorize?.();
  if (env.DB) {
    await initialize(env.DB, env);
    await env.DB.prepare(
      "INSERT INTO run_events (id, workspace_id, actor, kind, title, detail, status, created_at) VALUES (?, ?, 'human', 'connector_auth_requested', ?, 'OAuth must complete and health must pass before execution.', 'warning', ?)",
    )
      .bind(
        crypto.randomUUID(),
        currentWorkspaceId,
        `${connector.name} authorization requested`,
        new Date().toISOString(),
      )
      .run();
  }
  return {
    connector,
    status: "authorization_required" as const,
    authorizationUrl: authorization?.authorizationUrl ?? null,
    setupInstructions:
      "Complete provider OAuth or add the workspace-owned provider key in the Connections setup. Hytrax will not treat the connector as healthy until a live health check passes.",
  };
}

export async function configureConnector(
  env: ControlPlaneEnv,
  connectorId: string,
  input: unknown,
) {
  const parsed = connectorConfigureRequestSchema.parse(input);
  const currentWorkspaceId = workspaceFor(env);
  const connector = connectorDefaults.find((item) => item.id === connectorId);
  if (!connector) throw new Error("Connector not found");
  const unsupportedCapability = parsed.capabilities.find(
    (capability) => !connector.capabilities.includes(capability),
  );
  if (unsupportedCapability) {
    throw new Error(
      connector.name +
        " does not declare the " +
        unsupportedCapability +
        " capability.",
    );
  }
  const now = new Date().toISOString();
  if (env.DB) {
    await initialize(env.DB, env);
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO connector_credentials (id, workspace_id, connector_id, provider_account_ref, secret_ref, scopes_json, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(workspace_id, connector_id) DO UPDATE SET provider_account_ref = excluded.provider_account_ref, secret_ref = excluded.secret_ref, scopes_json = excluded.scopes_json, created_by = excluded.created_by, updated_at = excluded.updated_at",
      ).bind(
        currentWorkspaceId + ":" + connectorId,
        currentWorkspaceId,
        connectorId,
        parsed.providerAccountRef || null,
        parsed.secretRef,
        JSON.stringify(parsed.capabilities),
        env.actorId || "local-operator",
        now,
        now,
      ),
      env.DB.prepare(
        "UPDATE connector_installations SET status = 'needs_auth', health_message = ?, updated_at = ? WHERE workspace_id = ? AND connector_id = ?",
      ).bind(
        "Credential reference stored. Run a live provider health check before this connector can be used.",
        now,
        currentWorkspaceId,
        connectorId,
      ),
      env.DB.prepare(
        "INSERT INTO run_events (id, workspace_id, actor, kind, title, detail, status, created_at) VALUES (?, ?, 'human', 'connector_configured', ?, 'A workspace-owned secret reference was stored; no secret value was persisted.', 'warning', ?)",
      ).bind(
        crypto.randomUUID(),
        currentWorkspaceId,
        connector.name + " configuration saved",
        now,
      ),
    ]);
  }
  return {
    connectorId,
    status: "health_check_required" as const,
    providerAccountRef: parsed.providerAccountRef || null,
    capabilities: parsed.capabilities,
    secretStored: false,
    persisted: Boolean(env.DB),
    message:
      "Configuration saved as a reference only. Run a live health check before approving any external action.",
  };
}

export async function checkConnectorHealth(
  env: ControlPlaneEnv,
  connectorId: string,
) {
  const currentWorkspaceId = workspaceFor(env);
  const connector = connectorDefaults.find((item) => item.id === connectorId);
  if (!connector) throw new Error("Connector not found");
  if (!env.DB) {
    return {
      connectorId,
      status: "needs_auth" as const,
      ok: false,
      message:
        "A durable workspace configuration is required for health checks.",
      checkedAt: new Date().toISOString(),
    };
  }
  await initialize(env.DB, env);
  const credential = await env.DB.prepare(
    "SELECT provider_account_ref, secret_ref FROM connector_credentials WHERE workspace_id = ? AND connector_id = ?",
  )
    .bind(currentWorkspaceId, connectorId)
    .first<Record<string, unknown>>();
  if (!credential) {
    return {
      connectorId,
      status: "needs_auth" as const,
      ok: false,
      message: "No workspace-owned credential reference is configured.",
      checkedAt: new Date().toISOString(),
    };
  }
  const health = await registry
    .create(connectorId, {
      providerAccountRef: credential.provider_account_ref
        ? String(credential.provider_account_ref)
        : null,
      secretRef: String(credential.secret_ref),
    })
    .health();
  const status = health.ok ? "connected" : "error";
  const checkedAt = new Date().toISOString();
  await env.DB.prepare(
    "UPDATE connector_installations SET status = ?, health_message = ?, last_sync_at = ?, updated_at = ? WHERE workspace_id = ? AND connector_id = ?",
  )
    .bind(
      status,
      health.message,
      health.ok ? checkedAt : null,
      checkedAt,
      currentWorkspaceId,
      connectorId,
    )
    .run();
  return {
    connectorId,
    status,
    ok: health.ok,
    message: health.message,
    checkedAt,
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

export async function getReadiness(
  env: ControlPlaneEnv = {},
): Promise<ReadinessSnapshot> {
  const currentWorkspaceId = workspaceFor(env);
  const checks: ReadinessCheck[] = [
    {
      key: "workspace_identity",
      label: "Workspace identity",
      status: "ready" as const,
      detail: `${workspaceNameFor(env)} is scoped to ${currentWorkspaceId}.`,
      action: null,
    },
    {
      key: "policy_pack",
      label: "US + India policy pack",
      status: "ready" as const,
      detail:
        "Email remains approval-gated and unsupported regions are blocked.",
      action: null,
    },
    {
      key: "research_provider",
      label: "Research provider",
      status: "needs_setup" as const,
      detail:
        "Configure Exa or Apollo with a workspace-owned key, or pair the local Reach Runner before discovery can run.",
      action: "Open Connections",
    },
    {
      key: "model_provider",
      label: "Workspace model key",
      status: "needs_setup" as const,
      detail:
        "A customer-owned generation key and embedding-capable model are required; Hytrax has no shared fallback key.",
      action: "Configure model",
    },
    {
      key: "sender_mailbox",
      label: "Sender mailbox",
      status: "needs_setup" as const,
      detail:
        "Gmail or Outlook OAuth, sender verification, and domain authentication must pass before approval can execute.",
      action: "Connect mailbox",
    },
    {
      key: "contact_verifier",
      label: "Contact verification",
      status: "needs_setup" as const,
      detail:
        "ZeroBounce or an equivalent approved verifier must confirm business-email deliverability before send approval.",
      action: "Configure verifier",
    },
  ];
  if (env.DB) {
    await initialize(env.DB, env);
    const rows = await env.DB.prepare(
      "SELECT connector_id, status, health_message FROM connector_installations WHERE workspace_id = ?",
    )
      .bind(currentWorkspaceId)
      .all<Record<string, unknown>>();
    const byId = new Map(
      rows.results.map((row) => [String(row.connector_id), row]),
    );
    const researchRows = ["agent-reach", "exa", "apollo"]
      .map((id) => byId.get(id))
      .filter(Boolean);
    const research = researchRows.find((row) => row?.status === "connected");
    const researchDegraded = researchRows.find(
      (row) => row?.status === "error" || row?.status === "degraded",
    );
    const mailbox = byId.get("gmail") || byId.get("outlook");
    const verifier = byId.get("zerobounce");
    const researchCheck = checks.find(
      (check) => check.key === "research_provider",
    );
    const mailboxCheck = checks.find((check) => check.key === "sender_mailbox");
    if (research?.status === "connected") {
      if (researchCheck) {
        researchCheck.status = "ready";
        researchCheck.detail = String(research.health_message);
        researchCheck.action = null;
      }
    }
    if (researchDegraded && !research) {
      if (researchCheck) {
        researchCheck.status = "degraded";
        researchCheck.detail = String(researchDegraded.health_message);
      }
    }
    if (mailbox?.status === "connected") {
      if (mailboxCheck) {
        mailboxCheck.status = "ready";
        mailboxCheck.detail = String(mailbox.health_message);
        mailboxCheck.action = null;
      }
    }
    const verifierCheck = checks.find(
      (check) => check.key === "contact_verifier",
    );
    if (verifier?.status === "connected" && verifierCheck) {
      verifierCheck.status = "ready";
      verifierCheck.detail = String(verifier.health_message);
      verifierCheck.action = null;
    }
  }
  const status = checks.some((check) => check.status === "blocked")
    ? "blocked"
    : checks.some((check) => check.status === "degraded")
      ? "degraded"
      : checks.some((check) => check.status === "needs_setup")
        ? "needs_setup"
        : "ready";
  return readinessSnapshotSchema.parse({
    workspaceId: currentWorkspaceId,
    status,
    checks,
    checkedAt: new Date().toISOString(),
  });
}

export async function getRun(
  env: ControlPlaneEnv,
  runId: string,
): Promise<GtmRun | null> {
  const currentWorkspaceId = workspaceFor(env);
  if (!env.DB) {
    return (
      memory.runs.find(
        (run) => run.id === runId && run.workspaceId === currentWorkspaceId,
      ) ?? null
    );
  }
  await initialize(env.DB, env);
  const row = await env.DB.prepare(
    "SELECT * FROM gtm_runs WHERE id = ? AND workspace_id = ?",
  )
    .bind(runId, currentWorkspaceId)
    .first<Record<string, unknown>>();
  return row ? rowToRun(row) : null;
}

export async function getRunLeads(
  env: ControlPlaneEnv,
  runId: string,
): Promise<LeadSummary[]> {
  const currentWorkspaceId = workspaceFor(env);
  if (!env.DB) return [];
  await initialize(env.DB, env);
  const rows = await env.DB.prepare(
    "SELECT id, run_id, company_name, company_url, fit_score, fit_reasons_json, contact_points_json, evidence_json, created_at FROM prospects WHERE workspace_id = ? AND run_id = ? ORDER BY fit_score DESC LIMIT 500",
  )
    .bind(currentWorkspaceId, runId)
    .all<Record<string, unknown>>();
  return rows.results.map((row) => {
    let contacts: Array<{ status?: string }> = [];
    let fitReasons: string[] = [];
    let evidence: unknown[] = [];
    try {
      fitReasons = JSON.parse(String(row.fit_reasons_json || "[]"));
      contacts = JSON.parse(String(row.contact_points_json || "[]"));
      evidence = JSON.parse(String(row.evidence_json || "[]"));
    } catch {
      // A malformed provider payload is surfaced as an empty evidence set.
    }
    const verifiedContactCount = contacts.filter(
      (contact) => contact.status === "verified",
    ).length;
    return leadSummarySchema.parse({
      id: String(row.id),
      runId: String(row.run_id),
      companyName: String(row.company_name),
      companyUrl: String(row.company_url),
      fitScore: Number(row.fit_score),
      fitReasons,
      contactCount: contacts.length,
      verifiedContactCount,
      evidenceCount: evidence.length,
      status: verifiedContactCount > 0 ? "verified" : "researched",
      updatedAt: String(row.created_at),
    });
  });
}

export async function getRunEvents(
  env: ControlPlaneEnv,
  runId: string,
): Promise<MissionEvent[]> {
  const currentWorkspaceId = workspaceFor(env);
  if (!env.DB) {
    return memory.activity.map((event) =>
      missionEventSchema.parse({ ...event, runId }),
    );
  }
  await initialize(env.DB, env);
  const rows = await env.DB.prepare(
    "SELECT id, run_id, actor, kind, title, detail, status, created_at FROM run_events WHERE workspace_id = ? AND run_id = ? ORDER BY created_at DESC LIMIT 500",
  )
    .bind(currentWorkspaceId, runId)
    .all<Record<string, unknown>>();
  return rows.results.map((row) =>
    missionEventSchema.parse({
      id: String(row.id),
      runId: String(row.run_id || runId),
      actor: row.actor,
      kind: String(row.kind),
      title: String(row.title),
      detail: String(row.detail),
      status: row.status,
      createdAt: String(row.created_at),
    }),
  );
}

export async function getGrowthReport(
  env: ControlPlaneEnv,
  cadence: "daily" | "weekly" | "monthly" = "weekly",
): Promise<GrowthReport> {
  const currentWorkspaceId = workspaceFor(env);
  const end = new Date();
  const durationMs =
    cadence === "daily"
      ? 24 * 60 * 60 * 1000
      : cadence === "weekly"
        ? 7 * 24 * 60 * 60 * 1000
        : 30 * 24 * 60 * 60 * 1000;
  const start = new Date(end.getTime() - durationMs);
  let researched = 0;
  let qualified = 0;
  let sent = 0;
  let replies = 0;
  let suppressions = 0;
  let approvals = 0;
  if (env.DB) {
    await initialize(env.DB, env);
    const [prospects, messages, inbound, suppressionRows, approvalRows] =
      await Promise.all([
        env.DB.prepare(
          "SELECT fit_score FROM prospects WHERE workspace_id = ? AND created_at >= ?",
        )
          .bind(currentWorkspaceId, start.toISOString())
          .all<Record<string, unknown>>(),
        env.DB.prepare(
          "SELECT status FROM campaign_messages WHERE workspace_id = ? AND created_at >= ?",
        )
          .bind(currentWorkspaceId, start.toISOString())
          .all<Record<string, unknown>>(),
        env.DB.prepare(
          "SELECT id FROM messages WHERE workspace_id = ? AND direction = 'inbound' AND created_at >= ?",
        )
          .bind(currentWorkspaceId, start.toISOString())
          .all<Record<string, unknown>>(),
        env.DB.prepare(
          "SELECT contact_value FROM suppressions WHERE workspace_id = ? AND created_at >= ?",
        )
          .bind(currentWorkspaceId, start.toISOString())
          .all<Record<string, unknown>>(),
        env.DB.prepare(
          "SELECT id FROM approval_requests WHERE workspace_id = ? AND status = 'approved' AND requested_at >= ?",
        )
          .bind(currentWorkspaceId, start.toISOString())
          .all<Record<string, unknown>>(),
      ]);
    researched = prospects.results.length;
    qualified = prospects.results.filter(
      (row) => Number(row.fit_score) >= 70,
    ).length;
    sent = messages.results.filter((row) =>
      ["sent", "delivered", "replied"].includes(String(row.status)),
    ).length;
    replies = inbound.results.length;
    suppressions = suppressionRows.results.length;
    approvals = approvalRows.results.length;
  }
  const report = growthReportSchema.parse({
    id: crypto.randomUUID(),
    workspaceId: currentWorkspaceId,
    cadence,
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    headline:
      sent > 0
        ? `${replies} replies from ${sent} outbound messages in the current ${cadence} window.`
        : `${researched} leads researched; outbound remains gated until readiness passes.`,
    metrics: [
      {
        key: "researched",
        label: "Leads researched",
        value: researched,
        displayValue: String(researched),
        detail: "Candidate records with stored source evidence.",
        tone: "lime",
      },
      {
        key: "qualified",
        label: "Qualified leads",
        value: qualified,
        displayValue: String(qualified),
        detail: "Fit score at or above the default 70 threshold.",
        tone: "blue",
      },
      {
        key: "approved",
        label: "Approved actions",
        value: approvals,
        displayValue: String(approvals),
        detail: "Human decisions recorded in the period.",
        tone: "amber",
      },
      {
        key: "replies",
        label: "Inbound replies",
        value: replies,
        displayValue: String(replies),
        detail: "Provider receipts or reply events; no open tracking.",
        tone: "rose",
      },
    ],
    wins:
      qualified > 0 ? [`${qualified} leads crossed the fit threshold.`] : [],
    blockers: [
      ...(suppressions > 0
        ? [`${suppressions} contacts were suppressed.`]
        : []),
      ...(sent === 0
        ? ["No outbound message has a verified provider receipt."]
        : []),
    ],
    recommendations: [
      "Review the highest-fit leads and verify business email routes before requesting a batch approval.",
      "Connect a workspace-owned mailbox and complete sender/domain health checks before enabling follow-ups.",
    ],
    generatedAt: new Date().toISOString(),
  });
  if (env.DB) {
    await env.DB.prepare(
      "INSERT OR REPLACE INTO growth_reports (id, workspace_id, cadence, period_start, period_end, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        report.id,
        currentWorkspaceId,
        cadence,
        report.periodStart,
        report.periodEnd,
        JSON.stringify(report),
        report.generatedAt,
      )
      .run();
  }
  return report;
}

export async function persistApprovalPacket(
  db: D1Database,
  input: {
    runId: string;
    plan: AutonomousGtmPlan;
    matches: ProspectMatch[];
    discoveryProvider: string;
    workspaceId?: string;
    modelVersion?: string;
  },
): Promise<string> {
  const currentWorkspaceId = input.workspaceId || defaultWorkspaceId;
  const approvalId = crypto.randomUUID();
  const snapshotId = crypto.randomUUID();
  const now = new Date().toISOString();
  const selectedMatches = input.matches.slice(0, 25);
  const exactMessageProspectIndexes: number[] = [];
  const exactMessages = selectedMatches.flatMap((match, matchIndex) => {
    const companyName = match.companyName || new URL(match.companyUrl).hostname;
    return match.contactPoints
      .filter((contact) => contact.type === "business_email")
      .slice(0, 4)
      .map((contact) => {
        exactMessageProspectIndexes.push(matchIndex);
        const evidence = [...match.site.evidence, ...contact.evidence];
        const draft = createOutreachDraft({
          recipient: {
            companyName,
            email: contact.value,
            contactStatus: contact.status,
            recipientCountryKnown: input.plan.icp.regions.length > 0,
            country: input.plan.icp.regions[0],
            consent: false,
            suppressed: false,
          },
          senderName: "Hytrax GTM",
          senderCompany: input.plan.companyName,
          offer: input.plan.offerSummary,
          proofPoints: match.fitReasons.slice(0, 3),
          callToAction: input.plan.callToAction,
          campaignApproved: false,
          senderVerified: false,
          evidence,
        });
        return {
          messageId: draft.draftId,
          companyName,
          recipientName: null,
          recipientEmail: contact.value,
          fitScore: match.fitScore,
          evidenceIds: evidence.map((item) => item.id),
          subject: draft.subject,
          body: draft.body,
          followUps: draft.followUps,
          policyResult: draft.policy.result,
          policyReasonCodes: draft.policy.reasonCodes,
        };
      });
  });
  const contacts = exactMessages.length;
  const snapshotDefinition = {
    runId: input.runId,
    plan: input.plan,
    discoveryProvider: input.discoveryProvider,
    exactMessages,
    policyVersion: "baseline-2026-08-11",
    modelVersion: input.modelVersion || "planning-v1",
  };
  const snapshotHash = await sha256Hex(JSON.stringify(snapshotDefinition));
  const packet: NonNullable<ApprovalRequest["packet"]> = {
    audience: input.plan.audience,
    whyNow: input.plan.whyNow,
    targetRoles: input.plan.icp.targetRoles,
    regions: input.plan.icp.regions,
    selectedAccounts: selectedMatches.slice(0, 12).map((match) => ({
      companyName: match.companyName || new URL(match.companyUrl).hostname,
      companyUrl: match.companyUrl,
      fitScore: match.fitScore,
      fitReasons: match.fitReasons,
      contactCount: match.contactPoints.filter(
        (contact) => contact.type === "business_email",
      ).length,
    })),
    subject: exactMessages[0]?.subject || input.plan.subject,
    messagePreview: exactMessages[0]?.body || input.plan.messagePreview,
    followUpCount: 2,
    plannedActions: [
      "Review every recipient and exact first-touch/follow-up draft",
      "Send only through an authenticated mailbox",
      "Monitor replies and stop on opt-out",
      "Ask again before any materially changed action",
    ],
    blockedActions: [
      "No private-profile scraping",
      "No unverifiable personal data",
      "No send without mailbox OAuth, sender verification, and verified email",
      "No voice or social posting",
    ],
    discoveryProvider: input.discoveryProvider,
    snapshotHash,
    messageCount: exactMessages.length,
    exactMessages,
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
  const prospectRows = selectedMatches.map((match) => {
    const prospectId = crypto.randomUUID();
    return {
      prospectId,
      match,
      companyName: match.companyName || new URL(match.companyUrl).hostname,
    };
  });
  const statements = [
    ...prospectRows.map(({ prospectId, match, companyName }) =>
      db
        .prepare(
          "INSERT INTO prospects (id, workspace_id, run_id, company_name, company_url, fit_score, fit_reasons_json, contact_points_json, evidence_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          prospectId,
          currentWorkspaceId,
          input.runId,
          companyName,
          match.companyUrl,
          match.fitScore,
          JSON.stringify(match.fitReasons),
          JSON.stringify(match.contactPoints),
          JSON.stringify(match.site.evidence),
          now,
        ),
    ),
    db
      .prepare(
        "INSERT INTO campaign_snapshots (id, workspace_id, run_id, version, snapshot_hash, policy_version, model_version, sender_connector_id, definition_json, created_at) VALUES (?, ?, ?, 1, ?, ?, ?, NULL, ?, ?)",
      )
      .bind(
        snapshotId,
        currentWorkspaceId,
        input.runId,
        snapshotHash,
        "baseline-2026-08-11",
        input.modelVersion || "planning-v1",
        JSON.stringify(snapshotDefinition),
        now,
      ),
    ...exactMessages.flatMap((message, index) => {
      const matchIndex = exactMessageProspectIndexes[index] ?? 0;
      const prospectId =
        prospectRows[Math.max(matchIndex, 0)]?.prospectId ?? null;
      return [
        db
          .prepare(
            "INSERT INTO campaign_messages (id, workspace_id, run_id, snapshot_id, prospect_id, step, recipient_email, recipient_name, subject, body, evidence_ids_json, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'draft', ?, ?)",
          )
          .bind(
            message.messageId,
            currentWorkspaceId,
            input.runId,
            snapshotId,
            prospectId,
            message.recipientEmail,
            message.recipientName,
            message.subject,
            message.body,
            JSON.stringify(message.evidenceIds),
            now,
            now,
          ),
        ...message.followUps.map((followUp) =>
          db
            .prepare(
              "INSERT INTO campaign_messages (id, workspace_id, run_id, snapshot_id, prospect_id, step, recipient_email, recipient_name, subject, body, evidence_ids_json, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)",
            )
            .bind(
              `${message.messageId}:followup:${followUp.step}`,
              currentWorkspaceId,
              input.runId,
              snapshotId,
              prospectId,
              followUp.step,
              message.recipientEmail,
              message.recipientName,
              followUp.subject,
              followUp.body,
              JSON.stringify(message.evidenceIds),
              now,
              now,
            ),
        ),
      ];
    }),
    db
      .prepare(
        "INSERT INTO approval_requests (id, workspace_id, run_id, kind, title, summary, risk, status, requested_by, requested_at, expires_at, required_role, connector_id, action_preview, evidence_count, packet_json, snapshot_hash) VALUES (?, ?, ?, 'campaign_launch', ?, ?, 'high', 'pending', 'Autonomous GTM employee', ?, ?, 'reviewer', NULL, ?, ?, ?, ?)",
      )
      .bind(
        approvalId,
        currentWorkspaceId,
        input.runId,
        `Approve ${input.matches.length} selected accounts and outreach plan`,
        `Hytrax inferred the audience, researched public evidence, chose ${input.matches.length} accounts, found ${contacts} public business contact points, and prepared the sequence.`,
        now,
        iso(7 * 24 * 60),
        `${input.matches.length} accounts · ${contacts} contacts · 1 first-touch · 2 follow-ups`,
        evidenceCount,
        JSON.stringify(packet),
        snapshotHash,
      ),
    db
      .prepare(
        "UPDATE gtm_runs SET status = 'waiting_approval', stage = 'approval', progress = 70, approval_id = ?, audience_summary = ?, selected_account_count = ?, selected_contact_count = ?, last_blocker = NULL, updated_at = ? WHERE id = ? AND workspace_id = ?",
      )
      .bind(
        approvalId,
        input.plan.audience,
        input.matches.length,
        contacts,
        now,
        input.runId,
        currentWorkspaceId,
      ),
    db
      .prepare(
        "INSERT INTO run_events (id, workspace_id, run_id, actor, kind, title, detail, status, created_at) VALUES (?, ?, ?, 'agent', 'approval_requested', 'Research complete — your decision is ready', ?, 'warning', ?)",
      )
      .bind(
        crypto.randomUUID(),
        currentWorkspaceId,
        input.runId,
        `${input.matches.length} accounts selected autonomously from ${input.discoveryProvider}. Review the evidence and approve or reject the complete next action.`,
        now,
      ),
  ];
  await db.batch(statements);
  return approvalId;
}
