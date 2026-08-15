"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  ActivityEvent,
  ApprovalRequest,
  Connector,
  DashboardSnapshot,
  GrowthReport,
  GtmRun,
  LeadSummary,
  MissionEvent,
  OutreachDraft,
  ProspectResearch,
  ReadinessSnapshot,
  SiteIntelligence,
} from "@hytrax/contracts";

const apiUrl =
  process.env.NEXT_PUBLIC_API_URL ??
  (typeof window !== "undefined" &&
  ["localhost", "127.0.0.1"].includes(window.location.hostname)
    ? "http://localhost:8787"
    : "https://hytrax-gtm-api-dev.manojhv13.workers.dev");

type ApiEnvelope<T> = {
  ok: boolean;
  data?: T;
  message?: string;
};

const navItems = [
  { id: "command", label: "Command center", glyph: "⌁" },
  { id: "leads", label: "Lead room", glyph: "◎" },
  { id: "approvals", label: "Approval queue", glyph: "✓" },
  { id: "reports", label: "Growth reports", glyph: "▥" },
  { id: "research", label: "Evidence inspector", glyph: "◌" },
  { id: "connectors", label: "Connectors", glyph: "⟐" },
  { id: "activity", label: "Activity log", glyph: "↗" },
] as const;

type ViewId = (typeof navItems)[number]["id"];

const fallbackDashboard: DashboardSnapshot = {
  workspaceId: "demo-workspace",
  workspaceName: "Hytrax GTM / Rehai",
  autonomyMode: "approval_required",
  metrics: [
    {
      key: "accounts",
      label: "Accounts researched",
      value: "—",
      detail: "Connect the API to load live data",
      tone: "lime",
    },
    {
      key: "qualified",
      label: "High-fit accounts",
      value: "—",
      detail: "Evidence scoring is ready",
      tone: "blue",
    },
    {
      key: "approvals",
      label: "Waiting for approval",
      value: "—",
      detail: "Nothing sends automatically",
      tone: "amber",
    },
    {
      key: "reply",
      label: "Positive reply rate",
      value: "—",
      detail: "Metrics appear after a connected run",
      tone: "rose",
    },
  ],
  approvals: [],
  connectors: [],
  runs: [],
  activity: [],
  generatedAt: new Date().toISOString(),
};

const fallbackReadiness: ReadinessSnapshot = {
  workspaceId: "demo-workspace",
  status: "needs_setup",
  checks: [
    {
      key: "workspace_identity",
      label: "Workspace identity",
      status: "ready",
      detail: "Local operator workspace",
      action: null,
    },
    {
      key: "research_provider",
      label: "Research provider",
      status: "needs_setup",
      detail: "Connect a workspace-owned provider or pair Reach Runner.",
      action: "Open Connections",
    },
    {
      key: "model_provider",
      label: "Workspace model key",
      status: "needs_setup",
      detail: "Bring a generation and embedding-capable model key.",
      action: "Configure model",
    },
    {
      key: "sender_mailbox",
      label: "Sender mailbox",
      status: "needs_setup",
      detail: "Connect Gmail or Outlook before a send can execute.",
      action: "Connect mailbox",
    },
    {
      key: "contact_verifier",
      label: "Contact verification",
      status: "needs_setup",
      detail: "Connect an approved business-email verifier.",
      action: "Configure verifier",
    },
  ],
  checkedAt: new Date().toISOString(),
};

const fallbackReport: GrowthReport = {
  id: "empty-report",
  workspaceId: "demo-workspace",
  cadence: "weekly",
  periodStart: new Date(Date.now() - 7 * 86400000).toISOString(),
  periodEnd: new Date().toISOString(),
  headline: "Reports will show operational truth after the first mission.",
  metrics: [],
  wins: [],
  blockers: ["No verified provider receipt yet."],
  recommendations: [
    "Complete workspace readiness before requesting a send batch.",
  ],
  generatedAt: new Date().toISOString(),
};

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }).format(date);
}

function statusLabel(value: string): string {
  return value.replaceAll("_", " ");
}

function withoutWww(value: string): string | null {
  try {
    const parsed = new URL(value);
    if (!parsed.hostname.toLowerCase().startsWith("www.")) return null;
    parsed.hostname = parsed.hostname.slice(4);
    return parsed.toString();
  } catch {
    return null;
  }
}

export default function HomePage() {
  const [view, setView] = useState<ViewId>("command");
  const [dashboard, setDashboard] =
    useState<DashboardSnapshot>(fallbackDashboard);
  const [readiness, setReadiness] =
    useState<ReadinessSnapshot>(fallbackReadiness);
  const [report, setReport] = useState<GrowthReport>(fallbackReport);
  const [reportCadence, setReportCadence] = useState<
    "daily" | "weekly" | "monthly"
  >("weekly");
  const [leads, setLeads] = useState<LeadSummary[]>([]);
  const [runEvents, setRunEvents] = useState<MissionEvent[]>([]);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [siteUrl, setSiteUrl] = useState("");
  const [siteResult, setSiteResult] = useState<SiteIntelligence | null>(null);
  const [uploadSourceUrl, setUploadSourceUrl] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [research, setResearch] = useState<ProspectResearch | null>(null);
  const [draft, setDraft] = useState<OutreachDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [researching, setResearching] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [candidateUrls, setCandidateUrls] = useState("");
  const [icpKeywords, setIcpKeywords] = useState("");
  const [recipientFirstName, setRecipientFirstName] = useState("");
  const [recipientCompany, setRecipientCompany] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [senderName, setSenderName] = useState("");
  const [senderCompany, setSenderCompany] = useState("");
  const [offer, setOffer] = useState("");
  const [callToAction, setCallToAction] = useState("");
  const [missionUrl, setMissionUrl] = useState("https://rehai.rarestar.studio");
  const [setupConnector, setSetupConnector] = useState<Connector | null>(null);
  const [providerAccountRef, setProviderAccountRef] = useState("");
  const [secretRef, setSecretRef] = useState("");
  const [configuringConnector, setConfiguringConnector] = useState(false);

  const pendingApprovals = useMemo(
    () =>
      dashboard.approvals.filter((approval) => approval.status === "pending"),
    [dashboard.approvals],
  );
  const activeRun = dashboard.runs.find(
    (run) =>
      run.status === "queued" ||
      run.status === "waiting_approval" ||
      run.status === "running",
  );
  const runStages = [
    "understand",
    "research",
    "draft",
    "approval",
    "execute",
  ] as const;
  const activeRunStageIndex = activeRun
    ? activeRun.stage === "done"
      ? runStages.length
      : runStages.indexOf(activeRun.stage as (typeof runStages)[number])
    : -1;

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${apiUrl}${path}`, init);
    const payload = (await response.json()) as ApiEnvelope<T>;
    if (!response.ok || !payload.ok || payload.data === undefined) {
      throw new Error(payload.message ?? `Request failed (${response.status})`);
    }
    return payload.data;
  }

  async function loadDashboard(showError = false) {
    setDashboardLoading(true);
    try {
      const next = await request<DashboardSnapshot>("/v1/dashboard");
      setDashboard(next);
      const focusedRun =
        next.runs.find(
          (run) => run.status !== "completed" && run.status !== "cancelled",
        ) ?? next.runs[0];
      if (focusedRun) void loadRunData(focusedRun.id);
    } catch (caught) {
      if (showError) {
        setError(
          caught instanceof Error
            ? caught.message
            : "The dashboard could not be refreshed.",
        );
      }
    } finally {
      setDashboardLoading(false);
    }
  }

  async function loadReadiness() {
    try {
      setReadiness(await request<ReadinessSnapshot>("/v1/readiness"));
    } catch {
      // The command center keeps the last known readiness state during a transient outage.
    }
  }

  async function loadReport(cadence: "daily" | "weekly" | "monthly") {
    try {
      setReport(await request<GrowthReport>(`/v1/reports/${cadence}`));
    } catch {
      // Report generation is non-blocking for the mission console.
    }
  }

  async function loadRunData(runId: string) {
    try {
      const [nextLeads, nextEvents] = await Promise.all([
        request<LeadSummary[]>(`/v1/runs/${runId}/leads`),
        request<MissionEvent[]>(`/v1/runs/${runId}/events`),
      ]);
      setLeads(nextLeads);
      setRunEvents(nextEvents);
    } catch {
      setLeads([]);
      setRunEvents([]);
    }
  }

  useEffect(() => {
    void loadDashboard();
    void loadReadiness();
    void loadReport(reportCadence);
    const timer = window.setInterval(() => {
      void loadDashboard();
      void loadReadiness();
    }, 8_000);
    return () => window.clearInterval(timer);
  }, [reportCadence]);

  function splitValues(value: string): string[] {
    return value
      .split(/[\n,]/)
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  async function analyzeSite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setSiteResult(null);
    try {
      const requestSite = (url: string) =>
        request<SiteIntelligence>("/v1/intelligence", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url, maxPages: 1 }),
        });
      let data: SiteIntelligence;
      let usedAlternate = false;
      try {
        data = await requestSite(siteUrl);
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : "";
        const alternate = withoutWww(siteUrl);
        if (!alternate || !/530|resolve|origin/i.test(message)) throw caught;
        data = await requestSite(alternate);
        usedAlternate = true;
        setToast(`The www alias did not resolve; read ${alternate} instead.`);
      }
      setSiteResult(data);
      if (!usedAlternate) {
        setToast("Evidence captured. The agent can now use this source.");
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The intelligence run failed.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function researchCandidates(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResearching(true);
    setError(null);
    setResearch(null);
    try {
      const data = await request<ProspectResearch>("/v1/research/prospects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          candidates: splitValues(candidateUrls),
          icp: { keywords: splitValues(icpKeywords) },
        }),
      });
      setResearch(data);
      setToast(`${data.matches.length} evidence-backed matches returned.`);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "The research run failed.",
      );
    } finally {
      setResearching(false);
    }
  }

  async function analyzeUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!uploadFile) {
      setError("Choose an HTML export before importing it.");
      return;
    }
    setUploading(true);
    setError(null);
    setSiteResult(null);
    try {
      const form = new FormData();
      form.set("url", uploadSourceUrl);
      form.set("file", uploadFile);
      const data = await request<SiteIntelligence>("/v1/intelligence/upload", {
        method: "POST",
        body: form,
      });
      setSiteResult(data);
      setToast("HTML evidence captured. The upload was processed in memory.");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The HTML upload could not be processed.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function draftOutreach(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDrafting(true);
    setError(null);
    setDraft(null);
    try {
      const data = await request<OutreachDraft>("/v1/outreach/drafts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          recipient: {
            firstName: recipientFirstName || undefined,
            companyName: recipientCompany,
            email: recipientEmail,
            contactStatus: "unverified",
            recipientCountryKnown: false,
            consent: false,
            suppressed: false,
          },
          senderName,
          senderCompany,
          offer,
          proofPoints: siteResult?.headings.slice(0, 3) ?? [],
          callToAction,
          campaignApproved: false,
          senderVerified: false,
          evidence: siteResult?.evidence ?? [],
        }),
      });
      setDraft(data);
      setToast(`Draft created in ${data.status} mode. Nothing was sent.`);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The draft could not be created.",
      );
    } finally {
      setDrafting(false);
    }
  }

  async function launchMission(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await request<{ run: GtmRun; approval: ApprovalRequest }>(
        "/v1/runs/gtm",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            targetUrl: missionUrl,
          }),
        },
      );
      await loadDashboard(true);
      setToast(
        "Employee started. It is choosing the audience and accounts now.",
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The mission could not start.",
      );
    }
  }

  async function decide(approvalId: string, decision: "approve" | "reject") {
    setError(null);
    try {
      await request(`/v1/approvals/${approvalId}/decision`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          decision,
          note:
            decision === "approve"
              ? "Approved from the Hytrax command center."
              : "Rejected from the Hytrax command center.",
        }),
      });
      await loadDashboard(true);
      setToast(
        decision === "approve" ? "Approval recorded." : "Run stopped safely.",
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The approval could not be recorded.",
      );
    }
  }

  async function authorize(connector: Connector) {
    setError(null);
    try {
      await request(`/v1/connectors/${connector.id}/authorize`, {
        method: "POST",
      });
      setToast(
        `${connector.name} is ready for OAuth setup. No credentials are stored here.`,
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Connector setup could not start.",
      );
    }
  }

  async function saveConnectorSetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!setupConnector) return;
    setConfiguringConnector(true);
    setError(null);
    try {
      await request("/v1/connectors/" + setupConnector.id + "/configure", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          providerAccountRef: providerAccountRef.trim() || undefined,
          secretRef: secretRef.trim(),
          capabilities: setupConnector.capabilities,
        }),
      });
      const health = await request<{
        status: string;
        message: string;
      }>("/v1/connectors/" + setupConnector.id + "/health", {
        method: "POST",
      });
      await Promise.all([loadDashboard(), loadReadiness()]);
      setSetupConnector(null);
      setProviderAccountRef("");
      setSecretRef("");
      setToast(
        setupConnector.name +
          ": " +
          statusLabel(health.status) +
          " — " +
          health.message,
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Connector configuration could not be saved.",
      );
    } finally {
      setConfiguringConnector(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="brand-lockup" onClick={() => setView("command")}>
          <span className="brand-mark">H</span>
          <span>
            HYTRAX <i>GTM</i>
          </span>
        </button>
        <div className="topbar-status">
          <span className="status-dot" />
          <span>Autonomy online</span>
          <span className="topbar-divider" />
          <span className="workspace-name">{dashboard.workspaceName}</span>
          <span className="avatar">M</span>
        </div>
      </header>

      <div className="app-layout">
        <aside className="sidebar">
          <div className="workspace-switcher">
            <span className="workspace-icon">R</span>
            <span>
              <strong>Rehai workspace</strong>
              <small>Founder-led GTM</small>
            </span>
            <span className="chevron">⌄</span>
          </div>

          <p className="sidebar-label">Workspace</p>
          <nav className="sidebar-nav" aria-label="Workspace navigation">
            {navItems.map((item) => (
              <button
                className={view === item.id ? "nav-item active" : "nav-item"}
                key={item.id}
                onClick={() => setView(item.id)}
              >
                <span className="nav-glyph">{item.glyph}</span>
                {item.label}
                {item.id === "approvals" && pendingApprovals.length > 0 && (
                  <span className="nav-count">{pendingApprovals.length}</span>
                )}
              </button>
            ))}
          </nav>

          <div className="sidebar-spacer" />
          <div className="guardrail-card">
            <span className="guardrail-icon">◈</span>
            <strong>Approval-first mode</strong>
            <p>
              Agents research and draft autonomously. External actions pause for
              a human decision.
            </p>
            <button onClick={() => setView("approvals")}>
              Review guardrails <span>↗</span>
            </button>
          </div>
          <div className="sidebar-footer">
            <span>v0.3 durable employee</span>
            <span>·</span>
            <span>All systems nominal</span>
          </div>
        </aside>

        <section className="workspace-main">
          <div className="main-header">
            <div>
              <p className="kicker">AUTONOMOUS REVENUE OPERATING SYSTEM</p>
              <h1>
                One website in.
                <br />
                <em>You only approve.</em>
              </h1>
              <p className="header-copy">
                Hytrax understands the offer, chooses the ICP, finds and ranks
                accounts, prepares outreach, and handles replies. You approve
                each consequential next action.
              </p>
            </div>
            <div className="header-actions">
              <button
                className="ghost-button"
                onClick={() => void loadDashboard(true)}
              >
                ↻ Refresh
              </button>
              <button
                className="primary-button"
                onClick={() => setView("command")}
              >
                <span>＋</span> New mission
              </button>
            </div>
          </div>

          <div className="metrics-row">
            {dashboard.metrics.map((metric) => (
              <article
                className={`metric-card tone-${metric.tone}`}
                key={metric.key}
              >
                <div className="metric-topline">
                  <span>{metric.label}</span>
                  <span className="metric-spark">↗</span>
                </div>
                <strong>{metric.value}</strong>
                <small>{metric.detail}</small>
              </article>
            ))}
          </div>

          {error && (
            <div className="notice error" role="alert">
              <span>!</span>
              <p>{error}</p>
              <button onClick={() => setError(null)} aria-label="Dismiss error">
                ×
              </button>
            </div>
          )}

          <ReadinessStrip
            readiness={readiness}
            onConnectors={() => setView("connectors")}
            onReports={() => setView("reports")}
          />

          {view === "command" && (
            <>
              <section className="command-grid">
                <form className="panel mission-panel" onSubmit={launchMission}>
                  <div className="panel-heading">
                    <div>
                      <p className="kicker">MISSION CONTROL</p>
                      <h2>Hire the GTM employee.</h2>
                    </div>
                    <span className="live-pill">
                      <span /> LIVE GRAPH
                    </span>
                  </div>
                  <p className="panel-copy">
                    Give Hytrax only the company website. It derives the
                    audience, search strategy, targets, contacts, and sequence.
                    You do not build lists or choose the ICP.
                  </p>
                  <label>
                    Your company website
                    <input
                      value={missionUrl}
                      onChange={(event) => setMissionUrl(event.target.value)}
                      placeholder="https://yourcompany.com"
                      type="url"
                      required
                    />
                  </label>
                  <div className="mission-footer">
                    <span className="safe-note">
                      <span>●</span> ICP + research + drafting run automatically
                    </span>
                    <button className="primary-button" type="submit">
                      Start employee <span>↗</span>
                    </button>
                  </div>
                </form>

                <section className="panel run-panel">
                  <div className="panel-heading compact">
                    <div>
                      <p className="kicker">CURRENT RUN</p>
                      <h2>
                        {activeRun ? activeRun.name : "No active mission"}
                      </h2>
                    </div>
                    <span
                      className={activeRun ? "run-state waiting" : "run-state"}
                    >
                      {activeRun ? statusLabel(activeRun.status) : "ready"}
                    </span>
                  </div>
                  {activeRun ? (
                    <>
                      <div className="run-progress">
                        <span style={{ width: `${activeRun.progress}%` }} />
                      </div>
                      <div className="run-stages">
                        {[
                          "understand",
                          "research",
                          "draft",
                          "approval",
                          "execute",
                        ].map((stage, index) => (
                          <div
                            className={
                              index < activeRunStageIndex
                                ? "run-stage done"
                                : index === activeRunStageIndex
                                  ? "run-stage current"
                                  : "run-stage"
                            }
                            key={stage}
                          >
                            <span>
                              {index < activeRunStageIndex ? "✓" : index + 1}
                            </span>
                            <small>{stage}</small>
                          </div>
                        ))}
                      </div>
                      <div className="run-callout">
                        <span>◉</span>
                        <p>
                          {activeRun.lastBlocker
                            ? activeRun.lastBlocker
                            : activeRun.audienceSummary ||
                              "The employee is working autonomously."}{" "}
                          <button onClick={() => setView("approvals")}>
                            Open the decision →
                          </button>
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="empty-state">
                      <span>⌁</span>
                      <p>
                        Launch a mission to turn a public signal into an
                        approval-ready next step.
                      </p>
                    </div>
                  )}
                </section>
              </section>

              <section className="split-grid">
                <section className="panel approvals-panel">
                  <div className="panel-heading compact">
                    <div>
                      <p className="kicker">HUMAN CHECKPOINTS</p>
                      <h2>
                        Approval queue{" "}
                        <span className="heading-count">
                          {pendingApprovals.length}
                        </span>
                      </h2>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => setView("approvals")}
                    >
                      View all ↗
                    </button>
                  </div>
                  {pendingApprovals.slice(0, 2).map((approval) => (
                    <ApprovalRow
                      approval={approval}
                      key={approval.id}
                      onDecision={decide}
                    />
                  ))}
                  {pendingApprovals.length === 0 && (
                    <div className="empty-inline">
                      No decisions are waiting. The system is clear.
                    </div>
                  )}
                </section>
                <section className="panel activity-panel">
                  <div className="panel-heading compact">
                    <div>
                      <p className="kicker">TRACE</p>
                      <h2>Agent activity</h2>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => setView("activity")}
                    >
                      Full log ↗
                    </button>
                  </div>
                  <ActivityList events={dashboard.activity.slice(0, 4)} />
                </section>
              </section>
            </>
          )}

          {view === "leads" && (
            <section className="panel page-panel">
              <PageHeading
                eyebrow="LEAD ROOM"
                title="Evidence-backed accounts, ready for a decision."
                copy="Every row stays attached to its source count, fit score, and contact verification state. Select a mission from the command center to inspect its live lead set."
              />
              <LeadTable leads={leads} />
              {activeRun && (
                <div className="lead-room-footer">
                  <span>Focused mission: {activeRun.name}</span>
                  <button
                    className="text-button"
                    onClick={() => void loadRunData(activeRun.id)}
                  >
                    Refresh evidence ↗
                  </button>
                </div>
              )}
            </section>
          )}

          {view === "reports" && (
            <section className="panel page-panel">
              <PageHeading
                eyebrow="GROWTH REPORTS"
                title="Operational truth, then the next experiment."
                copy="Reports use stored lead, approval, send, reply, and suppression events. Recommendations are proposals; changing a mission still requires approval."
              />
              <div
                className="report-tabs"
                role="tablist"
                aria-label="Report cadence"
              >
                {(["daily", "weekly", "monthly"] as const).map((cadence) => (
                  <button
                    className={
                      reportCadence === cadence
                        ? "report-tab active"
                        : "report-tab"
                    }
                    key={cadence}
                    onClick={() => {
                      setReportCadence(cadence);
                      void loadReport(cadence);
                    }}
                  >
                    {cadence}
                  </button>
                ))}
              </div>
              <ReportPanel report={report} />
            </section>
          )}

          {view === "approvals" && (
            <section className="panel page-panel">
              <PageHeading
                eyebrow="HUMAN CHECKPOINTS"
                title="Review the decision. Click approve."
                copy="Hytrax chooses the ICP, accounts, contacts, message, and next step. Each packet shows the evidence and exact external action; approving resumes the same durable workflow."
              />
              <div className="approval-list">
                {dashboard.approvals.map((approval) => (
                  <ApprovalRow
                    approval={approval}
                    key={approval.id}
                    onDecision={decide}
                    expanded
                  />
                ))}
              </div>
            </section>
          )}

          {view === "connectors" && (
            <section className="panel page-panel">
              <PageHeading
                eyebrow="PLUGGABLE CONNECTORS"
                title="Your stack. One governed action layer."
                copy="Providers plug into typed capabilities. Research can run automatically; sending, writing, scheduling, and calling inherit workspace approval policy."
              />
              <div className="connector-grid">
                {dashboard.connectors.map((connector) => (
                  <ConnectorCard
                    connector={connector}
                    key={connector.id}
                    onAuthorize={authorize}
                    onConfigure={setSetupConnector}
                  />
                ))}
              </div>
            </section>
          )}

          {view === "activity" && (
            <section className="panel page-panel">
              <PageHeading
                eyebrow="AUDIT TRAIL"
                title="A replayable record of what the agents know and do."
                copy="Agent proposals, evidence captures, human decisions, connector health, and policy blocks stay visible to the workspace."
              />
              <ActivityList events={dashboard.activity} expanded />
            </section>
          )}

          {view === "research" && (
            <section className="research-view">
              <PageHeading
                eyebrow="RESEARCH LAB"
                title="Inspect what the employee found."
                copy="This diagnostic view is optional. Normal operation starts from one website and does not require you to supply an ICP or candidate list."
              />
              <div className="split-grid research-grid">
                <section className="panel compact-form">
                  <div className="panel-heading compact">
                    <div>
                      <p className="kicker">SITE INTELLIGENCE</p>
                      <h2>Read a company.</h2>
                    </div>
                    <span className="source-badge">PUBLIC WEB</span>
                  </div>
                  <p className="panel-copy">
                    Try <code>https://rehai.rarestar.studio</code> — the
                    canonical host without the missing <code>www</code> alias.
                  </p>
                  <form onSubmit={analyzeSite}>
                    <label>
                      Website URL
                      <input
                        value={siteUrl}
                        onChange={(event) => setSiteUrl(event.target.value)}
                        placeholder="https://company.com"
                        type="url"
                        required
                      />
                    </label>
                    <button
                      className="primary-button"
                      type="submit"
                      disabled={loading}
                    >
                      {loading ? "Reading evidence…" : "Understand site ↗"}
                    </button>
                  </form>
                  {siteResult && <SiteResult result={siteResult} />}
                  <div className="import-divider">
                    <span>OR IMPORT A STATIC EXPORT</span>
                  </div>
                  <form className="import-box" onSubmit={analyzeUpload}>
                    <label>
                      Original public URL
                      <input
                        value={uploadSourceUrl}
                        onChange={(event) =>
                          setUploadSourceUrl(event.target.value)
                        }
                        placeholder="https://company.com"
                        type="url"
                        required
                      />
                    </label>
                    <label>
                      HTML file (max 5 MB)
                      <input
                        accept=".html,.htm,text/html,application/xhtml+xml"
                        onChange={(event) =>
                          setUploadFile(event.target.files?.[0] ?? null)
                        }
                        type="file"
                        required
                      />
                    </label>
                    <button
                      className="secondary-button"
                      type="submit"
                      disabled={uploading}
                    >
                      {uploading ? "Importing…" : "Understand upload ↗"}
                    </button>
                    <small className="form-hint">
                      Use this when DNS, robots, or a Cloudflare origin blocks a
                      public fetch. Uploaded bytes are not persisted by this
                      local slice.
                    </small>
                  </form>
                </section>
                <form
                  className="panel compact-form"
                  onSubmit={researchCandidates}
                >
                  <div className="panel-heading compact">
                    <div>
                      <p className="kicker">CANDIDATE RESEARCH</p>
                      <h2>Find likely customers.</h2>
                    </div>
                    <span className="source-badge">ICP MATCH</span>
                  </div>
                  <p className="panel-copy">
                    Every match keeps the source page and public contact
                    evidence attached.
                  </p>
                  <label>
                    Candidate URLs
                    <textarea
                      value={candidateUrls}
                      onChange={(event) => setCandidateUrls(event.target.value)}
                      placeholder="https://candidate-one.com\nhttps://candidate-two.com"
                      required
                    />
                  </label>
                  <label>
                    ICP signals
                    <input
                      value={icpKeywords}
                      onChange={(event) => setIcpKeywords(event.target.value)}
                      placeholder="rehabilitation, clinical, AI"
                    />
                  </label>
                  <button
                    className="secondary-button"
                    type="submit"
                    disabled={researching}
                  >
                    {researching ? "Researching…" : "Research candidates ↗"}
                  </button>
                  {research && (
                    <div className="research-result">
                      <strong>
                        {research.matches.length} potential matches
                      </strong>
                      {research.matches.slice(0, 3).map((match) => (
                        <div className="match-line" key={match.companyUrl}>
                          <span>{match.companyName ?? match.companyUrl}</span>
                          <b>{match.fitScore}%</b>
                        </div>
                      ))}
                    </div>
                  )}
                </form>
              </div>
              <section className="panel outreach-lab">
                <div className="panel-heading compact">
                  <div>
                    <p className="kicker">REVIEWABLE OUTREACH</p>
                    <h2>Draft the next move.</h2>
                  </div>
                  <span className="source-badge amber">SEND BLOCKED</span>
                </div>
                <form className="outreach-form" onSubmit={draftOutreach}>
                  <div className="field-grid two-up">
                    <label>
                      First name
                      <input
                        value={recipientFirstName}
                        onChange={(event) =>
                          setRecipientFirstName(event.target.value)
                        }
                        placeholder="Riya"
                      />
                    </label>
                    <label>
                      Company
                      <input
                        value={recipientCompany}
                        onChange={(event) =>
                          setRecipientCompany(event.target.value)
                        }
                        placeholder="Acme"
                        required
                      />
                    </label>
                  </div>
                  <label>
                    Business email
                    <input
                      value={recipientEmail}
                      onChange={(event) =>
                        setRecipientEmail(event.target.value)
                      }
                      placeholder="riya@acme.com"
                      type="email"
                      required
                    />
                  </label>
                  <div className="field-grid two-up">
                    <label>
                      Your name
                      <input
                        value={senderName}
                        onChange={(event) => setSenderName(event.target.value)}
                        placeholder="Your name"
                        required
                      />
                    </label>
                    <label>
                      Your company
                      <input
                        value={senderCompany}
                        onChange={(event) =>
                          setSenderCompany(event.target.value)
                        }
                        placeholder="Your company"
                        required
                      />
                    </label>
                  </div>
                  <label>
                    Offer
                    <textarea
                      value={offer}
                      onChange={(event) => setOffer(event.target.value)}
                      placeholder="We help teams…"
                      required
                    />
                  </label>
                  <label>
                    Call to action
                    <input
                      value={callToAction}
                      onChange={(event) => setCallToAction(event.target.value)}
                      placeholder="Worth a 15-minute review?"
                      required
                    />
                  </label>
                  <button
                    className="secondary-button"
                    type="submit"
                    disabled={drafting}
                  >
                    {drafting ? "Writing…" : "Create policy-checked draft ↗"}
                  </button>
                </form>
                {draft && (
                  <div className="draft-result">
                    <span className="source-badge amber">
                      DRAFT {draft.status}
                    </span>
                    <h3>{draft.subject}</h3>
                    <p>{draft.body}</p>
                    <small>
                      Policy: {draft.policy.result} · no connector send occurred
                    </small>
                  </div>
                )}
              </section>
            </section>
          )}

          {toast && (
            <button className="toast" onClick={() => setToast(null)}>
              {toast}
              <span>×</span>
            </button>
          )}
          {setupConnector && (
            <div className="setup-modal-backdrop" role="presentation">
              <section
                className="setup-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="connector-setup-title"
              >
                <div className="panel-heading compact">
                  <div>
                    <p className="kicker">SECURE CONNECTION SETUP</p>
                    <h2 id="connector-setup-title">
                      Configure {setupConnector.name}.
                    </h2>
                  </div>
                  <button
                    className="icon-button"
                    onClick={() => setSetupConnector(null)}
                    aria-label="Close connector setup"
                  >
                    ×
                  </button>
                </div>
                <p className="panel-copy">
                  Store only a reference to a workspace-owned secret. Hytrax
                  never accepts or persists the raw API key or OAuth token.
                </p>
                <form className="compact-form" onSubmit={saveConnectorSetup}>
                  <label>
                    Secret-manager reference
                    <input
                      value={secretRef}
                      onChange={(event) => setSecretRef(event.target.value)}
                      placeholder="vault://hytrax/research/exa"
                      required
                    />
                  </label>
                  <label>
                    Provider account reference <span>(optional)</span>
                    <input
                      value={providerAccountRef}
                      onChange={(event) =>
                        setProviderAccountRef(event.target.value)
                      }
                      placeholder="team-or-sender-id"
                    />
                  </label>
                  <small className="form-hint">
                    <span>Capabilities: </span>
                    {setupConnector.capabilities.map(statusLabel).join(" · ")}.
                    A live health check must pass before any action is enabled.
                  </small>
                  <div className="setup-modal-actions">
                    <button
                      className="ghost-button"
                      type="button"
                      onClick={() => setSetupConnector(null)}
                    >
                      Cancel
                    </button>
                    <button
                      className="primary-button"
                      type="submit"
                      disabled={configuringConnector}
                    >
                      {configuringConnector
                        ? "Checking…"
                        : "Save reference & check ↗"}
                    </button>
                  </div>
                </form>
              </section>
            </div>
          )}
          {dashboardLoading && (
            <div className="sync-indicator">Syncing workspace…</div>
          )}
        </section>
      </div>
    </main>
  );
}

function PageHeading({
  eyebrow,
  title,
  copy,
}: {
  eyebrow: string;
  title: string;
  copy: string;
}) {
  return (
    <div className="page-heading">
      <p className="kicker">{eyebrow}</p>
      <h2>{title}</h2>
      <p>{copy}</p>
    </div>
  );
}

function ReadinessStrip({
  readiness,
  onConnectors,
  onReports,
}: {
  readiness: ReadinessSnapshot;
  onConnectors: () => void;
  onReports: () => void;
}) {
  const setupCount = readiness.checks.filter(
    (check) => check.status !== "ready",
  ).length;
  return (
    <section className={`readiness-strip readiness-${readiness.status}`}>
      <div className="readiness-lead">
        <span className="readiness-orb" />
        <div>
          <p className="kicker">LAUNCH READINESS</p>
          <strong>
            {readiness.status === "ready"
              ? "Ready for a governed mission"
              : `${setupCount} setup gates before outreach`}
          </strong>
          <small>
            {readiness.status === "ready"
              ? "Research, approvals, and mailbox receipts are healthy."
              : "No external message can leave while a required gate is unresolved."}
          </small>
        </div>
      </div>
      <div className="readiness-checks">
        {readiness.checks.map((check) => (
          <span className={`readiness-check ${check.status}`} key={check.key}>
            <i /> {check.label}
          </span>
        ))}
      </div>
      <div className="readiness-actions">
        <button className="text-button" onClick={onReports}>
          View report
        </button>
        <button className="secondary-button small" onClick={onConnectors}>
          Resolve setup ↗
        </button>
      </div>
    </section>
  );
}

function LeadTable({ leads }: { leads: LeadSummary[] }) {
  return leads.length ? (
    <div className="lead-table-wrap">
      <table className="lead-table">
        <thead>
          <tr>
            <th>Account</th>
            <th>Fit</th>
            <th>Evidence</th>
            <th>Contact route</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead.id}>
              <td>
                <strong>{lead.companyName}</strong>
                <a href={lead.companyUrl} target="_blank" rel="noreferrer">
                  {lead.companyUrl.replace(/^https?:\/\//, "")}
                </a>
              </td>
              <td>
                <span
                  className={`fit-score ${lead.fitScore >= 70 ? "good" : ""}`}
                >
                  {Math.round(lead.fitScore)}%
                </span>
              </td>
              <td>{lead.evidenceCount} sources</td>
              <td>
                {lead.verifiedContactCount > 0
                  ? `${lead.verifiedContactCount} verified`
                  : `${lead.contactCount} unverified`}
              </td>
              <td>
                <span className={`lead-status ${lead.status}`}>
                  {statusLabel(lead.status)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <div className="empty-state lead-empty">
      <span className="empty-glyph">◎</span>
      <strong>No lead set is loaded yet.</strong>
      <p>
        Start a mission, or use the Evidence inspector to validate a source
        before discovery.
      </p>
    </div>
  );
}

function ReportPanel({ report }: { report: GrowthReport }) {
  return (
    <div className="report-content">
      <div className="report-headline">
        <span className="source-badge">{report.cadence} window</span>
        <h3>{report.headline}</h3>
        <small>
          {formatDate(report.periodStart)} — {formatDate(report.periodEnd)} ·
          generated {formatTime(report.generatedAt)}
        </small>
      </div>
      <div className="report-metrics">
        {report.metrics.map((metric) => (
          <article
            className={`report-metric tone-${metric.tone}`}
            key={metric.key}
          >
            <span>{metric.label}</span>
            <strong>{metric.displayValue}</strong>
            <small>{metric.detail}</small>
          </article>
        ))}
      </div>
      <div className="report-columns">
        <ReportList
          title="What moved"
          items={report.wins}
          empty="No positive movement recorded yet."
        />
        <ReportList
          title="Guardrails and blockers"
          items={report.blockers}
          empty="No blockers recorded."
        />
        <ReportList
          title="Next experiments"
          items={report.recommendations}
          empty="No recommendations yet."
        />
      </div>
    </div>
  );
}

function ReportList({
  title,
  items,
  empty,
}: {
  title: string;
  items: string[];
  empty: string;
}) {
  return (
    <section className="report-list">
      <p className="kicker">{title}</p>
      {items.length ? (
        <ul>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="empty-inline">{empty}</p>
      )}
    </section>
  );
}

function ApprovalRow({
  approval,
  onDecision,
  expanded = false,
}: {
  approval: ApprovalRequest;
  onDecision: (id: string, decision: "approve" | "reject") => void;
  expanded?: boolean;
}) {
  const pending = approval.status === "pending";
  return (
    <article className={expanded ? "approval-row expanded" : "approval-row"}>
      <div className="approval-icon">
        {approval.kind === "campaign_launch" ? "✦" : "↗"}
      </div>
      <div className="approval-body">
        <div className="approval-title-line">
          <strong>{approval.title}</strong>
          <span className={`risk risk-${approval.risk}`}>
            {approval.risk} risk
          </span>
        </div>
        <p>{approval.summary}</p>
        {expanded && (
          <>
            <div className="approval-preview">
              <span>PROPOSED ACTION</span>
              {approval.actionPreview}
            </div>
            {approval.packet && (
              <div className="approval-packet">
                <div>
                  <span>AUDIENCE CHOSEN BY AI</span>
                  <p>{approval.packet.audience}</p>
                </div>
                <div className="packet-stats">
                  <b>{approval.packet.selectedAccounts.length}</b>
                  <small>selected accounts</small>
                  <b>
                    {approval.packet.selectedAccounts.reduce(
                      (total, account) => total + account.contactCount,
                      0,
                    )}
                  </b>
                  <small>public contact routes</small>
                </div>
                {approval.packet.selectedAccounts.length > 0 && (
                  <div className="packet-accounts">
                    {approval.packet.selectedAccounts
                      .slice(0, 5)
                      .map((account) => (
                        <div key={account.companyUrl}>
                          <strong>{account.companyName}</strong>
                          <span>{account.fitScore}% fit</span>
                          <small>{account.fitReasons[0]}</small>
                        </div>
                      ))}
                  </div>
                )}
                <div className="packet-message">
                  <span>MESSAGE PREVIEW</span>
                  <strong>{approval.packet.subject}</strong>
                  <p>{approval.packet.messagePreview}</p>
                </div>
                {approval.packet.exactMessages &&
                  approval.packet.exactMessages.length > 0 && (
                    <details className="exact-message-review">
                      <summary>
                        Review exact sequence (
                        {approval.packet.exactMessages.length} messages)
                      </summary>
                      <div className="exact-message-list">
                        {approval.packet.exactMessages.map((message) => (
                          <article
                            className="exact-message"
                            key={message.messageId}
                          >
                            <div className="exact-message-meta">
                              <strong>{message.companyName}</strong>
                              <span>{message.recipientEmail}</span>
                              <b>{message.fitScore}% fit</b>
                            </div>
                            <strong>{message.subject}</strong>
                            <p>{message.body}</p>
                            <div className="exact-message-foot">
                              <span>
                                {message.evidenceIds.length} cited sources ·{" "}
                                {message.policyResult}
                              </span>
                              <span>{message.followUps.length} follow-ups</span>
                            </div>
                            {message.followUps.length > 0 && (
                              <ol>
                                {message.followUps.map((followUp) => (
                                  <li key={followUp.step}>
                                    Day {followUp.delayDays}: {followUp.subject}
                                  </li>
                                ))}
                              </ol>
                            )}
                          </article>
                        ))}
                      </div>
                    </details>
                  )}
                <small>
                  Discovery: {approval.packet.discoveryProvider} ·{" "}
                  {approval.packet.followUpCount} planned follow-ups
                  {approval.packet.snapshotHash
                    ? " · snapshot " + approval.packet.snapshotHash.slice(0, 12)
                    : ""}
                </small>
              </div>
            )}
          </>
        )}
        <small>
          {formatDate(approval.requestedAt)} · {approval.requestedBy} ·{" "}
          {approval.evidenceCount} evidence items
        </small>
      </div>
      {pending ? (
        <div className="approval-actions">
          <button
            className="reject-button"
            onClick={() => onDecision(approval.id, "reject")}
          >
            Reject
          </button>
          <button
            className="approve-button"
            onClick={() => onDecision(approval.id, "approve")}
          >
            Approve <span>↗</span>
          </button>
        </div>
      ) : (
        <span className={`decision-pill ${approval.status}`}>
          {statusLabel(approval.status)}
        </span>
      )}
    </article>
  );
}

function ConnectorCard({
  connector,
  onAuthorize,
  onConfigure,
}: {
  connector: Connector;
  onAuthorize: (connector: Connector) => void;
  onConfigure: (connector: Connector) => void;
}) {
  const connected = connector.status === "connected";
  return (
    <article className="connector-card">
      <div className="connector-top">
        <span className={`connector-logo connector-${connector.category}`}>
          {connector.name.slice(0, 1)}
        </span>
        <span className={`connector-status ${connector.status}`}>
          <span />
          {statusLabel(connector.status)}
        </span>
      </div>
      <h3>{connector.name}</h3>
      <p>{connector.description}</p>
      <div className="connector-capabilities">
        {connector.capabilities.slice(0, 3).map((capability) => (
          <span key={capability}>{statusLabel(capability)}</span>
        ))}
      </div>
      <div className="connector-foot">
        <small>{connector.healthMessage}</small>
        {!connected && connector.status !== "disabled" && (
          <div className="connector-actions">
            <button onClick={() => onAuthorize(connector)}>
              {connector.status === "planned" ? "Prepare" : "Connect"} ↗
            </button>
            <button onClick={() => onConfigure(connector)}>Configure</button>
          </div>
        )}
      </div>
    </article>
  );
}

function ActivityList({
  events,
  expanded = false,
}: {
  events: ActivityEvent[];
  expanded?: boolean;
}) {
  return (
    <div className={expanded ? "activity-list expanded" : "activity-list"}>
      {events.map((event) => (
        <div className="activity-row" key={event.id}>
          <span className={`activity-dot ${event.status}`} />
          <div>
            <strong>{event.title}</strong>
            <p>{event.detail}</p>
            <small>
              {formatTime(event.createdAt)} · {event.actor}
            </small>
          </div>
        </div>
      ))}
      {events.length === 0 && (
        <div className="empty-inline">No activity yet.</div>
      )}
    </div>
  );
}

function SiteResult({ result }: { result: SiteIntelligence }) {
  return (
    <div className="site-result">
      <div>
        <span className="source-badge">EVIDENCE CAPTURED</span>
        <h3>{result.title ?? result.canonicalUrl}</h3>
        <p>{result.description ?? result.textPreview}</p>
      </div>
      <div className="site-stats">
        <span>
          <b>{result.socialProfiles.length}</b> social profiles
        </span>
        <span>
          <b>{result.contactPoints.length}</b> public contacts
        </span>
      </div>
    </div>
  );
}
