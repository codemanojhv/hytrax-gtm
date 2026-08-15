import { Hono } from "hono";
import { cors } from "hono/cors";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import {
  approvalDecisionRequestSchema,
  connectorConfigureRequestSchema,
  gtmRunRequestSchema,
  httpUrlSchema,
  intelligenceRequestSchema,
  outreachDraftRequestSchema,
  outreachReplyRequestSchema,
  prospectResearchRequestSchema,
} from "@hytrax/contracts";
import {
  growthReportSchema,
  gtmRunSchema,
  leadSummarySchema,
  missionEventSchema,
  readinessSnapshotSchema,
} from "@hytrax/contracts";
import {
  createOutreachDraft,
  draftOutreachReply,
  runProspectResearch,
  runSiteIntelligence,
  runSiteIntelligenceFromHtml,
} from "@hytrax/graph";
import {
  authorizeConnector,
  checkConnectorHealth,
  configureConnector,
  decideApproval,
  getApprovals,
  getConnectors,
  getDashboard,
  getGrowthReport,
  getReadiness,
  getRun,
  getRunEvents,
  getRunLeads,
  ingestInboundReply,
  launchGtmRun,
} from "./control-plane.js";
import {
  AuthError,
  resolveTenant,
  resolveWebhookTenant,
  type TenantContext,
} from "./auth.js";
import { GtmEmployeeWorkflow, SiteIntelligenceWorkflow } from "./workflows.js";

type Bindings = {
  ALLOWED_ORIGIN?: string;
  ENVIRONMENT?: string;
  DEV_WORKSPACE_ID?: string;
  DEV_WORKSPACE_NAME?: string;
  DEV_USER_ID?: string;
  EMAIL_WEBHOOK_SECRET?: string;
  SUPABASE_JWKS_URL?: string;
  SUPABASE_JWT_SECRET?: string;
  SUPABASE_ISSUER?: string;
  SUPABASE_AUDIENCE?: string;
  DB?: D1Database;
  AI?: Ai;
  WEB_SEARCH?: WebSearch;
  SITE_INTELLIGENCE_WORKFLOW?: {
    create(options: {
      id?: string;
      params: { runId: string; url: string };
    }): Promise<{ id: string }>;
  };
  GTM_EMPLOYEE_WORKFLOW?: Workflow;
};

type Variables = { tenant: TenantContext };

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.use("*", async (context, next) => {
  const origin = context.env?.ALLOWED_ORIGIN
    ? context.env.ALLOWED_ORIGIN.split(",").map((value) => value.trim())
    : ["http://localhost:3000", "http://127.0.0.1:3000"];
  return cors({
    origin,
    allowHeaders: [
      "Content-Type",
      "Authorization",
      "Idempotency-Key",
      "X-Hytrax-Workspace",
      "X-Hytrax-Signature",
    ],
    allowMethods: ["GET", "POST", "OPTIONS"],
  })(context, next);
});

app.use("*", async (context, next) => {
  const pathname = new URL(context.req.url).pathname;
  if (pathname === "/health" || pathname === "/v1/webhooks/email/reply") {
    return next();
  }
  try {
    const tenant = await resolveTenant(context.req.raw, context.env ?? {});
    context.set("tenant", tenant);
    return next();
  } catch (error) {
    if (error instanceof AuthError) {
      return context.json(
        { ok: false, error: error.code, message: error.message },
        error.status,
      );
    }
    throw error;
  }
});

app.use("/v1/webhooks/email/reply", async (context, next) => {
  try {
    const tenant = await resolveWebhookTenant(
      context.req.raw,
      await context.req.raw.clone().text(),
      context.env ?? {},
    );
    context.set("tenant", tenant);
    return next();
  } catch (error) {
    if (error instanceof AuthError) {
      return context.json(
        { ok: false, error: error.code, message: error.message },
        error.status,
      );
    }
    throw error;
  }
});

function controlEnv(context: {
  env: Bindings;
  get: (key: "tenant") => TenantContext;
}) {
  const tenant = context.get("tenant");
  return {
    ...context.env,
    workspaceId: tenant.workspaceId,
    workspaceName: tenant.workspaceName,
    environment: tenant.environment,
    actorId: tenant.userId,
    actorRole: tenant.role,
  };
}

app.get("/health", (context) =>
  context.json({
    ok: true,
    service: "hytrax-gtm-api",
    now: new Date().toISOString(),
  }),
);

app.get("/v1", (context) =>
  context.json({
    name: "Hytrax GTM API",
    version: "0.1.0",
    capabilities: [
      "site-intelligence",
      "uploaded-html-intelligence",
      "prospect-research",
      "outreach-drafting",
      "reply-triage",
      "approval-control-plane",
      "pluggable-connectors",
      "gtm-dashboard",
    ],
  }),
);

app.get("/v1/dashboard", (context) =>
  getDashboard(controlEnv(context)).then((data) =>
    context.json({ ok: true, data }, 200),
  ),
);

app.get("/v1/connectors", (context) =>
  getConnectors(controlEnv(context)).then((data) =>
    context.json({ ok: true, data }, 200),
  ),
);

app.get("/v1/approvals", (context) =>
  getApprovals(controlEnv(context)).then((data) =>
    context.json({ ok: true, data }, 200),
  ),
);

app.get("/v1/readiness", (context) =>
  getReadiness(controlEnv(context)).then((data) =>
    context.json({ ok: true, data }, 200),
  ),
);

app.get("/v1/runs/:id", async (context) => {
  const run = await getRun(controlEnv(context), context.req.param("id"));
  if (!run) return context.json({ ok: false, error: "run_not_found" }, 404);
  return context.json({ ok: true, data: gtmRunSchema.parse(run) }, 200);
});

app.get("/v1/runs/:id/leads", async (context) => {
  const data = await getRunLeads(controlEnv(context), context.req.param("id"));
  return context.json(
    { ok: true, data: data.map((lead) => leadSummarySchema.parse(lead)) },
    200,
  );
});

app.get("/v1/runs/:id/events", async (context) => {
  const data = await getRunEvents(controlEnv(context), context.req.param("id"));
  return context.json(
    { ok: true, data: data.map((event) => missionEventSchema.parse(event)) },
    200,
  );
});

app.get("/v1/reports/:cadence", async (context) => {
  const cadence = z
    .enum(["daily", "weekly", "monthly"])
    .safeParse(context.req.param("cadence"));
  if (!cadence.success) {
    return context.json({ ok: false, error: "invalid_report_cadence" }, 400);
  }
  const report = await getGrowthReport(controlEnv(context), cadence.data);
  return context.json(
    { ok: true, data: growthReportSchema.parse(report) },
    200,
  );
});

app.post(
  "/v1/approvals/:id/decision",
  zValidator("json", approvalDecisionRequestSchema),
  async (context) => {
    const result = await decideApproval(
      controlEnv(context),
      context.req.param("id"),
      context.req.valid("json"),
    );
    return context.json({ ok: true, data: result }, 200);
  },
);

app.post(
  "/v1/runs/gtm",
  zValidator("json", gtmRunRequestSchema),
  async (context) => {
    const result = await launchGtmRun(
      controlEnv(context),
      context.req.valid("json"),
    );
    return context.json({ ok: true, data: result }, 202);
  },
);

app.post("/v1/connectors/:id/authorize", async (context) => {
  const result = await authorizeConnector(
    controlEnv(context),
    context.req.param("id"),
  );
  return context.json({ ok: true, data: result }, 200);
});

app.post(
  "/v1/connectors/:id/configure",
  zValidator("json", connectorConfigureRequestSchema),
  async (context) => {
    const role = context.get("tenant").role;
    if (!["owner", "admin"].includes(role)) {
      return context.json(
        {
          ok: false,
          error: "connector_admin_required",
          message: "Only workspace owners or admins can configure connectors.",
        },
        403,
      );
    }
    const result = await configureConnector(
      controlEnv(context),
      context.req.param("id"),
      context.req.valid("json"),
    );
    return context.json({ ok: true, data: result }, 200);
  },
);

app.post("/v1/connectors/:id/health", async (context) => {
  const result = await checkConnectorHealth(
    controlEnv(context),
    context.req.param("id"),
  );
  return context.json({ ok: true, data: result }, 200);
});

app.post(
  "/v1/intelligence",
  zValidator("json", intelligenceRequestSchema),
  async (context) => {
    const input = context.req.valid("json");
    const result = await runSiteIntelligence(input.url);
    return context.json({ ok: true, data: result }, 200);
  },
);

app.post("/v1/intelligence/upload", async (context) => {
  const contentType = context.req.header("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return context.json(
      {
        ok: false,
        error: "multipart_required",
        message: "Use multipart/form-data.",
      },
      415,
    );
  }
  const contentLength = Number(context.req.header("content-length") ?? 0);
  if (contentLength > 6_000_000) {
    return context.json({ ok: false, error: "upload_too_large" }, 413);
  }
  const form = await context.req.raw.formData();
  const sourceUrl = form.get("url");
  const file = form.get("file");
  const parsedUrl =
    typeof sourceUrl === "string" ? httpUrlSchema.safeParse(sourceUrl) : null;
  if (!parsedUrl?.success) {
    return context.json(
      {
        ok: false,
        error: "source_url_required",
        message: "A public site URL is required.",
      },
      400,
    );
  }
  if (!(file instanceof File)) {
    return context.json(
      {
        ok: false,
        error: "html_file_required",
        message: "Upload one HTML file.",
      },
      400,
    );
  }
  if (file.size > 5_000_000) {
    return context.json({ ok: false, error: "file_too_large" }, 413);
  }
  const isHtml =
    file.type === "text/html" ||
    file.type === "application/xhtml+xml" ||
    /\.x?html?$/i.test(file.name);
  if (!isHtml) {
    return context.json(
      {
        ok: false,
        error: "html_file_required",
        message: "Only HTML files are accepted.",
      },
      415,
    );
  }
  const result = await runSiteIntelligenceFromHtml(
    parsedUrl.data,
    await file.text(),
  );
  return context.json({ ok: true, data: result }, 200);
});

app.post(
  "/v1/research/prospects",
  zValidator("json", prospectResearchRequestSchema),
  async (context) => {
    const input = context.req.valid("json");
    const result = await runProspectResearch(input.candidates, input.icp);
    return context.json({ ok: true, data: result }, 200);
  },
);

app.post(
  "/v1/outreach/drafts",
  zValidator("json", outreachDraftRequestSchema),
  async (context) => {
    const input = context.req.valid("json");
    const result = createOutreachDraft(input);
    return context.json({ ok: true, data: result }, 200);
  },
);

app.post(
  "/v1/outreach/replies/draft",
  zValidator("json", outreachReplyRequestSchema),
  async (context) => {
    const input = context.req.valid("json");
    const result = draftOutreachReply(input);
    return context.json({ ok: true, data: result }, 200);
  },
);

app.post(
  "/v1/webhooks/email/reply",
  zValidator(
    "json",
    outreachReplyRequestSchema.extend({
      runId: z.string().optional(),
      providerMessageId: z.string().optional(),
    }),
  ),
  async (context) => {
    const input = context.req.valid("json");
    const triage = draftOutreachReply(input);
    const result = await ingestInboundReply(
      {
        ...controlEnv(context),
        webhookSignatureValid: Boolean(
          context.req.header("x-hytrax-signature"),
        ),
      },
      input,
      triage,
    );
    return context.json({ ok: true, data: result }, 202);
  },
);

app.post(
  "/v1/runs/site-intelligence",
  zValidator("json", intelligenceRequestSchema),
  async (context) => {
    const input = context.req.valid("json");
    if (!context.env?.SITE_INTELLIGENCE_WORKFLOW) {
      return context.json(
        { ok: false, error: "workflow_binding_missing" },
        503,
      );
    }
    const runId = crypto.randomUUID();
    const instance = await context.env.SITE_INTELLIGENCE_WORKFLOW.create({
      id: runId,
      params: { runId, url: input.url },
    });
    return context.json(
      { ok: true, runId, workflowInstanceId: instance.id, status: "queued" },
      202,
    );
  },
);

app.onError((error, context) => {
  const requestId = context.req.header("cf-ray") || crypto.randomUUID();
  console.error(
    JSON.stringify({
      type: "request_error",
      requestId,
      errorType: error.name,
      path: new URL(context.req.url).pathname,
    }),
  );
  return context.json(
    {
      ok: false,
      error: "request_failed",
      requestId,
      message:
        context.env?.ENVIRONMENT === "development"
          ? error.message
          : "Request could not be completed.",
    },
    500,
  );
});

app.notFound((context) => context.json({ ok: false, error: "not_found" }, 404));

export default app;
export { app };
export { GtmEmployeeWorkflow, SiteIntelligenceWorkflow };
