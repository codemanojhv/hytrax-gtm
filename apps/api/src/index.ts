import { Hono } from "hono";
import { cors } from "hono/cors";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import {
  approvalDecisionRequestSchema,
  gtmRunRequestSchema,
  httpUrlSchema,
  intelligenceRequestSchema,
  outreachDraftRequestSchema,
  outreachReplyRequestSchema,
  prospectResearchRequestSchema,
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
  decideApproval,
  getApprovals,
  getConnectors,
  getDashboard,
  ingestInboundReply,
  launchGtmRun,
} from "./control-plane.js";
import { GtmEmployeeWorkflow, SiteIntelligenceWorkflow } from "./workflows.js";

type Bindings = {
  ALLOWED_ORIGIN?: string;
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

const app = new Hono<{ Bindings: Bindings }>();

app.use("*", async (context, next) => {
  const origin = context.env?.ALLOWED_ORIGIN
    ? context.env.ALLOWED_ORIGIN.split(",").map((value) => value.trim())
    : ["http://localhost:3000", "http://127.0.0.1:3000"];
  return cors({
    origin,
    allowHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
    allowMethods: ["GET", "POST", "OPTIONS"],
  })(context, next);
});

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
  getDashboard(context.env ?? {}).then((data) =>
    context.json({ ok: true, data }, 200),
  ),
);

app.get("/v1/connectors", (context) =>
  getConnectors(context.env ?? {}).then((data) =>
    context.json({ ok: true, data }, 200),
  ),
);

app.get("/v1/approvals", (context) =>
  getApprovals(context.env ?? {}).then((data) =>
    context.json({ ok: true, data }, 200),
  ),
);

app.post(
  "/v1/approvals/:id/decision",
  zValidator("json", approvalDecisionRequestSchema),
  async (context) => {
    const result = await decideApproval(
      context.env ?? {},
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
      context.env ?? {},
      context.req.valid("json"),
    );
    return context.json({ ok: true, data: result }, 202);
  },
);

app.post("/v1/connectors/:id/authorize", async (context) => {
  const result = await authorizeConnector(
    context.env ?? {},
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
    const result = await ingestInboundReply(context.env ?? {}, input, triage);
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
  console.error(
    JSON.stringify({ type: "request_error", message: error.message }),
  );
  return context.json(
    { ok: false, error: "request_failed", message: error.message },
    500,
  );
});

app.notFound((context) => context.json({ ok: false, error: "not_found" }, 404));

export default app;
export { app };
export { GtmEmployeeWorkflow, SiteIntelligenceWorkflow };
