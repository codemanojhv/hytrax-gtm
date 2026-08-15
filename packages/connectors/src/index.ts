import type {
  AutonomyMode,
  Connector,
  ConnectorCapability,
} from "@hytrax/contracts";

export type ConnectorAction =
  "read" | "enrich" | "draft" | "send" | "write" | "schedule" | "notify";

export type ConnectorInput = Record<string, unknown>;

export type ConnectorContext = {
  workspaceId: string;
  actorId: string;
  approvalId?: string;
  idempotencyKey: string;
};

export type ConnectorResult = {
  ok: boolean;
  providerRequestId?: string;
  data?: Record<string, unknown>;
  errorCode?: string;
  message: string;
};

export type ConnectorAdapter = {
  manifest: Connector;
  authorize?: () => Promise<{
    authorizationUrl: string | null;
    setupInstructions?: string;
  }>;
  health: () => Promise<{ ok: boolean; message: string }>;
  execute: (
    action: ConnectorAction,
    input: ConnectorInput,
    context: ConnectorContext,
  ) => Promise<ConnectorResult>;
};

export type ConnectorFactory = (
  config: Record<string, unknown>,
) => ConnectorAdapter;

export type ConnectorRegistration = {
  id: string;
  name: string;
  providerLabel: string;
  category: Connector["category"];
  description: string;
  capabilities: ConnectorCapability[];
  defaultApprovalMode: AutonomyMode;
  create: ConnectorFactory;
};

export class ConnectorRegistry {
  private readonly registrations = new Map<string, ConnectorRegistration>();

  register(registration: ConnectorRegistration): void {
    if (this.registrations.has(registration.id)) {
      throw new Error(`Connector already registered: ${registration.id}`);
    }
    this.registrations.set(registration.id, registration);
  }

  list(): ConnectorRegistration[] {
    return [...this.registrations.values()];
  }

  create(id: string, config: Record<string, unknown> = {}): ConnectorAdapter {
    const registration = this.registrations.get(id);
    if (!registration) throw new Error(`Unknown connector: ${id}`);
    return registration.create(config);
  }
}

function createPlannedAdapter(
  registration: ConnectorRegistration,
): ConnectorAdapter {
  const now = new Date().toISOString();
  return {
    manifest: {
      id: registration.id,
      name: registration.name,
      category: registration.category,
      description: registration.description,
      capabilities: registration.capabilities,
      status: "planned",
      approvalMode: registration.defaultApprovalMode,
      providerLabel: registration.providerLabel,
      lastSyncAt: null,
      healthMessage:
        "Connector contract registered; authorization is required before use.",
    },
    authorize: async () => ({
      authorizationUrl: null,
      setupInstructions: `${registration.providerLabel} is registered but has no workspace credentials. Configure the provider through the secure Connections flow, then run a live health check.`,
    }),
    health: async () => ({
      ok: false,
      message: `No ${registration.providerLabel} credentials are configured (${now}).`,
    }),
    execute: async () => ({
      ok: false,
      errorCode: "connector_not_configured",
      message: `${registration.providerLabel} is registered but not configured for this workspace.`,
    }),
  };
}

export function createDefaultConnectorRegistry(): ConnectorRegistry {
  const registry = new ConnectorRegistry();
  const planned = (
    id: string,
    name: string,
    providerLabel: string,
    category: Connector["category"],
    description: string,
    capabilities: ConnectorCapability[],
    defaultApprovalMode: AutonomyMode = "approval_required",
  ): ConnectorRegistration => ({
    id,
    name,
    providerLabel,
    category,
    description,
    capabilities,
    defaultApprovalMode,
    create: () =>
      createPlannedAdapter({
        id,
        name,
        providerLabel,
        category,
        description,
        capabilities,
        defaultApprovalMode,
        create: () => {
          throw new Error("Nested connector factory is not callable");
        },
      }),
  });

  for (const registration of [
    planned(
      "agent-reach",
      "Agent Reach",
      "Agent Reach",
      "research",
      "Public web and social research through the isolated Reach Runner.",
      ["site_read", "social_read", "contact_enrich"],
      "autonomous_safe",
    ),
    planned(
      "exa",
      "Exa",
      "Exa",
      "research",
      "Public discovery and semantic company research using a workspace-owned Exa key.",
      ["site_read"],
      "autonomous_safe",
    ),
    planned(
      "apollo",
      "Apollo.io",
      "Apollo.io",
      "research",
      "Workspace-owned account and business-contact enrichment with provider attribution.",
      ["site_read", "contact_enrich"],
      "approval_required",
    ),
    planned(
      "zerobounce",
      "ZeroBounce",
      "ZeroBounce",
      "research",
      "Business-email verification with explicit provider status and usage accounting.",
      ["contact_enrich"],
      "autonomous_safe",
    ),
    planned(
      "gmail",
      "Gmail",
      "Google Gmail",
      "email",
      "OAuth mailbox sync, draft creation, approved send, and reply webhooks.",
      ["email_send", "email_receive"],
    ),
    planned(
      "outlook",
      "Outlook",
      "Microsoft Graph",
      "email",
      "Microsoft 365 mailbox sync, draft creation, approved send, and replies.",
      ["email_send", "email_receive"],
    ),
    planned(
      "hubspot",
      "HubSpot",
      "HubSpot",
      "crm",
      "CRM account/contact sync, lifecycle updates, and activity write-back.",
      ["crm_write"],
    ),
    planned(
      "slack",
      "Slack",
      "Slack",
      "ops",
      "Approval notifications, run alerts, and operator activity summaries.",
      ["notification"],
      "autonomous_safe",
    ),
    planned(
      "calendar",
      "Calendar",
      "Google/Microsoft Calendar",
      "calendar",
      "Meeting availability and booking after a prospect explicitly requests time.",
      ["calendar_write"],
    ),
    planned(
      "voice",
      "Voice",
      "Twilio/Telnyx",
      "voice",
      "Consent-bound call tasks and disclosed AI voice workflows.",
      ["voice_call"],
    ),
  ]) {
    registry.register(registration);
  }
  return registry;
}
