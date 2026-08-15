import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import {
  runAutonomousPlanning,
  runProspectResearch,
  runSiteIntelligence,
} from "@hytrax/graph";
import type { ProspectMatch } from "@hytrax/contracts";
import { persistApprovalPacket } from "./control-plane.js";

export type SiteIntelligenceParams = {
  runId: string;
  url: string;
};

export type GtmEmployeeParams = {
  runId: string;
  workspaceId: string;
  targetUrl: string;
  name: string;
  goal: string;
  regions?: string[];
  targetCount?: number;
  channels?: string[];
  allowRemoteProviders?: boolean;
  modelVersion?: string;
};

type WebSearchBinding = {
  search(input: { query: string; limit?: number }): Promise<{
    items: Array<{ url: string; title: string; description?: string }>;
    metadata: { query: string; requestId: string; latencyMs: number };
  }>;
};

type AiBinding = Parameters<typeof runAutonomousPlanning>[2];

type WorkflowEnv = {
  DB: D1Database;
  ENVIRONMENT?: string;
  AI?: AiBinding;
  WEB_SEARCH?: WebSearchBinding;
};

type ApprovalDecisionEvent = {
  approvalId: string;
  decision: "approved" | "rejected" | "cancelled";
  note?: string;
};

function companyRoot(url: string): string {
  const parsed = new URL(url);
  parsed.pathname = "/";
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString();
}

function sourceSiteCandidates(
  site: Awaited<ReturnType<typeof runSiteIntelligence>>,
): string[] {
  const sourceHost = new URL(site.canonicalUrl).hostname;
  const blocked = [
    "linkedin.com",
    "facebook.com",
    "instagram.com",
    "x.com",
    "youtube.com",
    "wikipedia.org",
    "wa.me",
  ];
  const urls = new Set<string>();
  for (const link of site.links) {
    try {
      const root = companyRoot(link);
      const host = new URL(root).hostname;
      if (
        host === sourceHost ||
        blocked.some((domain) => host.endsWith(domain))
      )
        continue;
      urls.add(root);
    } catch {
      // The intelligence contract should already contain valid URLs.
    }
  }
  return [...urls].slice(0, 12);
}

async function discoverCandidates(
  plan: Awaited<ReturnType<typeof runAutonomousPlanning>>,
  targetUrl: string,
  site: Awaited<ReturnType<typeof runSiteIntelligence>>,
  search?: WebSearchBinding,
): Promise<{ urls: string[]; provider: string }> {
  if (!search) {
    return {
      urls: sourceSiteCandidates(site),
      provider: "source website relationship graph",
    };
  }
  const urls = new Set<string>();
  for (const query of plan.searchQueries.slice(0, 3)) {
    const response = await search.search({ query, limit: 8 });
    for (const item of response.items) {
      try {
        const url = companyRoot(item.url);
        if (
          [
            "linkedin.com",
            "facebook.com",
            "instagram.com",
            "x.com",
            "youtube.com",
            "wikipedia.org",
          ].some((domain) => new URL(url).hostname.endsWith(domain))
        )
          continue;
        urls.add(url);
      } catch {
        // Ignore malformed provider results and keep the evidence boundary strict.
      }
    }
  }
  urls.delete(companyRoot(targetUrl));
  return { urls: [...urls].slice(0, 12), provider: "Cloudflare Web Search" };
}

async function event(
  db: D1Database,
  workspaceId: string,
  runId: string,
  kind: string,
  title: string,
  detail: string,
  status: "info" | "success" | "warning" | "blocked" = "info",
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO run_events (id, workspace_id, run_id, actor, kind, title, detail, status, created_at) VALUES (?, ?, ?, 'agent', ?, ?, ?, ?, ?)",
    )
    .bind(
      crypto.randomUUID(),
      workspaceId,
      runId,
      kind,
      title,
      detail,
      status,
      new Date().toISOString(),
    )
    .run();
}

export class SiteIntelligenceWorkflow extends WorkflowEntrypoint<
  WorkflowEnv,
  SiteIntelligenceParams
> {
  async run(event: WorkflowEvent<SiteIntelligenceParams>, step: WorkflowStep) {
    return step.do("fetch-and-extract-site", async () =>
      runSiteIntelligence(event.payload.url),
    );
  }
}

export class GtmEmployeeWorkflow extends WorkflowEntrypoint<
  WorkflowEnv,
  GtmEmployeeParams
> {
  async run(eventData: WorkflowEvent<GtmEmployeeParams>, step: WorkflowStep) {
    const params = eventData.payload;
    const site = await step.do("understand-company-site", async () => {
      await this.env.DB.prepare(
        "UPDATE gtm_runs SET status = 'running', stage = 'understand', progress = 15, updated_at = ? WHERE id = ? AND workspace_id = ?",
      )
        .bind(new Date().toISOString(), params.runId, params.workspaceId)
        .run();
      const result = await runSiteIntelligence(params.targetUrl);
      await event(
        this.env.DB,
        params.workspaceId,
        params.runId,
        "site_understood",
        "Company understood",
        `Captured ${result.evidence.length} source records, ${result.socialProfiles.length} social profiles, and ${result.contactPoints.length} public contact points.`,
        "success",
      );
      return result;
    });

    const plan = await step.do("infer-icp-and-search-plan", async () => {
      await this.env.DB.prepare(
        "UPDATE gtm_runs SET stage = 'research', progress = 30, updated_at = ? WHERE id = ? AND workspace_id = ?",
      )
        .bind(new Date().toISOString(), params.runId, params.workspaceId)
        .run();
      const result = await runAutonomousPlanning(
        site,
        params.goal,
        params.allowRemoteProviders === false ? undefined : this.env.AI,
      );
      await event(
        this.env.DB,
        params.workspaceId,
        params.runId,
        "audience_inferred",
        "Audience chosen autonomously",
        result.audience,
        "success",
      );
      return result;
    });

    const discovery = await step.do("discover-target-accounts", async () => {
      try {
        const result = await discoverCandidates(
          plan,
          params.targetUrl,
          site,
          params.allowRemoteProviders === false
            ? undefined
            : this.env.WEB_SEARCH,
        );
        await event(
          this.env.DB,
          params.workspaceId,
          params.runId,
          "accounts_discovered",
          "Candidate accounts discovered",
          `${result.urls.length} candidate company sites found using ${result.provider}.`,
          result.urls.length ? "success" : "warning",
        );
        return result;
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Discovery provider unavailable";
        await event(
          this.env.DB,
          params.workspaceId,
          params.runId,
          "discovery_degraded",
          "Discovery provider unavailable",
          `${message}. The workflow will preserve the plan and request connector setup instead of inventing prospects.`,
          "blocked",
        );
        const fallbackUrls = sourceSiteCandidates(site);
        return {
          urls: fallbackUrls,
          provider: fallbackUrls.length
            ? "source website relationship graph (Web Search unavailable)"
            : "Cloudflare Web Search unavailable",
        };
      }
    });

    const matches = await step.do("research-and-rank-accounts", async () => {
      if (discovery.urls.length === 0) return [] as ProspectMatch[];
      const research = await runProspectResearch(discovery.urls, plan.icp);
      const qualified = research.matches
        .filter((match) => match.fitScore > 0 || match.contactPoints.length > 0)
        .slice(0, params.targetCount ?? 12);
      await this.env.DB.prepare(
        "UPDATE gtm_runs SET stage = 'draft', progress = 55, updated_at = ? WHERE id = ? AND workspace_id = ?",
      )
        .bind(new Date().toISOString(), params.runId, params.workspaceId)
        .run();
      await event(
        this.env.DB,
        params.workspaceId,
        params.runId,
        "accounts_ranked",
        "Accounts researched and ranked",
        `${qualified.length} accounts passed the evidence threshold; ${research.errors.length} candidates failed safely.`,
        qualified.length ? "success" : "warning",
      );
      return qualified;
    });

    const approvalId = await step.do(
      "create-human-approval-packet",
      async () => {
        if (matches.length === 0) {
          const now = new Date().toISOString();
          const id = crypto.randomUUID();
          const packet = {
            audience: plan.audience,
            whyNow: plan.whyNow,
            targetRoles: plan.icp.targetRoles,
            regions: plan.icp.regions,
            selectedAccounts: [],
            subject: plan.subject,
            messagePreview: plan.messagePreview,
            followUpCount: 2,
            plannedActions: [
              "Enable a compliant discovery connector",
              "Resume this same durable run",
            ],
            blockedActions: ["No prospects invented", "No outreach attempted"],
            discoveryProvider: discovery.provider,
          };
          await this.env.DB.batch([
            this.env.DB.prepare(
              "INSERT INTO approval_requests (id, workspace_id, run_id, kind, title, summary, risk, status, requested_by, requested_at, expires_at, required_role, connector_id, action_preview, evidence_count, packet_json) VALUES (?, ?, ?, 'connector_auth', 'Enable account discovery', ?, 'medium', 'pending', 'Autonomous GTM employee', ?, ?, 'admin', 'agent-reach', 'Connect a discovery provider and resume this run', 0, ?)",
            ).bind(
              id,
              params.workspaceId,
              params.runId,
              `The employee inferred the audience but ${discovery.provider} returned no usable company sites.`,
              now,
              new Date(Date.now() + 7 * 86400000).toISOString(),
              JSON.stringify(packet),
            ),
            this.env.DB.prepare(
              "UPDATE gtm_runs SET status = 'waiting_approval', stage = 'approval', progress = 45, approval_id = ?, audience_summary = ?, last_blocker = 'Account discovery connector unavailable', updated_at = ? WHERE id = ? AND workspace_id = ?",
            ).bind(id, plan.audience, now, params.runId, params.workspaceId),
          ]);
          return id;
        }
        return persistApprovalPacket(this.env.DB, {
          runId: params.runId,
          plan,
          matches,
          discoveryProvider: discovery.provider,
          workspaceId: params.workspaceId,
          modelVersion: params.modelVersion,
        });
      },
    );

    const decision = await step.waitForEvent<ApprovalDecisionEvent>(
      "wait-for-operator-approval",
      { type: "approval-decision", timeout: "7 days" },
    );

    if (!decision || decision.payload.decision !== "approved") {
      await step.do("stop-rejected-action", async () => {
        await this.env.DB.prepare(
          "UPDATE gtm_runs SET status = 'cancelled', stage = 'done', progress = 100, last_blocker = ?, updated_at = ? WHERE id = ? AND workspace_id = ?",
        )
          .bind(
            decision?.payload.note || "Operator rejected the proposed action",
            new Date().toISOString(),
            params.runId,
            params.workspaceId,
          )
          .run();
        await event(
          this.env.DB,
          params.workspaceId,
          params.runId,
          "run_cancelled",
          "Run stopped safely",
          "No external connector action was executed.",
          "blocked",
        );
      });
      return { runId: params.runId, approvalId, status: "cancelled" };
    }

    if (matches.length === 0) {
      return step.do("hold-unresolved-discovery-gate", async () => {
        await this.env.DB.prepare(
          "UPDATE gtm_runs SET status = 'failed', stage = 'done', progress = 100, approval_id = NULL, last_blocker = 'Discovery was approved but no provider connection became healthy', updated_at = ? WHERE id = ? AND workspace_id = ?",
        )
          .bind(new Date().toISOString(), params.runId, params.workspaceId)
          .run();
        await event(
          this.env.DB,
          params.workspaceId,
          params.runId,
          "discovery_gate_unresolved",
          "Discovery approval could not execute",
          "The approval was recorded, but no discovery provider became healthy. No account, contact, draft, or external action was invented.",
          "blocked",
        );
        return {
          runId: params.runId,
          status: "blocked",
          blocker: "discovery_provider_not_connected",
        };
      });
    }

    return step.do("execute-approved-action-or-fail-closed", async () => {
      const mailbox = await this.env.DB.prepare(
        "SELECT status FROM connector_installations WHERE workspace_id = ? AND connector_id IN ('gmail', 'outlook') AND status = 'connected' LIMIT 1",
      )
        .bind(params.workspaceId)
        .first<{ status: string }>();
      if (!mailbox) {
        const now = new Date().toISOString();
        const connectorApprovalId = crypto.randomUUID();
        await this.env.DB.batch([
          this.env.DB.prepare(
            "INSERT INTO approval_requests (id, workspace_id, run_id, kind, title, summary, risk, status, requested_by, requested_at, expires_at, required_role, connector_id, action_preview, evidence_count, packet_json) VALUES (?, ?, ?, 'connector_auth', 'Connect the sender mailbox', 'The campaign plan is approved. Hytrax cannot send until Gmail or Outlook OAuth is connected and healthy.', 'critical', 'pending', 'Execution agent', ?, ?, 'admin', NULL, 'Authorize mailbox · verify sender · resume approved run', 0, ?)",
          ).bind(
            connectorApprovalId,
            params.workspaceId,
            params.runId,
            now,
            new Date(Date.now() + 7 * 86400000).toISOString(),
            JSON.stringify({
              audience: plan.audience,
              whyNow: plan.whyNow,
              targetRoles: plan.icp.targetRoles,
              regions: plan.icp.regions,
              selectedAccounts: [],
              subject: plan.subject,
              messagePreview: plan.messagePreview,
              followUpCount: 2,
              plannedActions: [
                "Authorize the sender mailbox",
                "Re-check suppression and policy",
                "Send the already approved messages",
              ],
              blockedActions: ["No message sent while connector is unhealthy"],
              discoveryProvider: discovery.provider,
            }),
          ),
          this.env.DB.prepare(
            "UPDATE gtm_runs SET status = 'waiting_approval', stage = 'execute', progress = 82, approval_id = ?, last_blocker = 'Sender mailbox is not connected', updated_at = ? WHERE id = ? AND workspace_id = ?",
          ).bind(connectorApprovalId, now, params.runId, params.workspaceId),
        ]);
        await event(
          this.env.DB,
          params.workspaceId,
          params.runId,
          "connector_gate",
          "Approved plan held at mailbox gate",
          "No email was sent. Connect Gmail or Outlook to continue this exact approved run.",
          "blocked",
        );
        return {
          runId: params.runId,
          status: "blocked",
          blocker: "mailbox_not_connected",
        };
      }
      const now = new Date().toISOString();
      await this.env.DB.prepare(
        "UPDATE gtm_runs SET status = 'failed', stage = 'execute', progress = 82, approval_id = NULL, last_blocker = 'Mailbox connector has no executable send adapter', updated_at = ? WHERE id = ? AND workspace_id = ?",
      )
        .bind(now, params.runId, params.workspaceId)
        .run();
      await event(
        this.env.DB,
        params.workspaceId,
        params.runId,
        "execution_blocked",
        "Send adapter is not configured",
        "A mailbox was marked connected, but no provider send implementation returned a receipt. The run remains blocked and no message was claimed as sent.",
        "blocked",
      );
      return {
        runId: params.runId,
        status: "blocked",
        blocker: "mail_send_adapter_not_configured",
      };
    });
  }
}
