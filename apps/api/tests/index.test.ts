import { describe, expect, it } from "vitest";
import app from "../src/index.js";

describe("api", () => {
  it("reports health", async () => {
    const response = await app.request("http://localhost/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      service: "hytrax-gtm-api",
    });
  });

  it("returns the approval-first dashboard control plane", async () => {
    const response = await app.request("http://localhost/v1/dashboard");
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      ok: boolean;
      data: {
        autonomyMode: string;
        approvals: unknown[];
        connectors: unknown[];
      };
    };
    expect(payload).toMatchObject({
      ok: true,
      data: {
        autonomyMode: "approval_required",
      },
    });
    expect(payload.data.connectors.length).toBeGreaterThan(0);
  });

  it("exposes truthful workspace readiness", async () => {
    const response = await app.request("http://localhost/v1/readiness");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      data: {
        workspaceId: "demo-workspace",
        status: "needs_setup",
        checks: expect.arrayContaining([
          expect.objectContaining({
            key: "research_provider",
            status: "needs_setup",
          }),
          expect.objectContaining({
            key: "sender_mailbox",
            status: "needs_setup",
          }),
        ]),
      },
    });
  });

  it("returns a bounded growth report without inventing activity", async () => {
    const response = await app.request("http://localhost/v1/reports/weekly");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      data: {
        workspaceId: "demo-workspace",
        cadence: "weekly",
        metrics: expect.arrayContaining([
          expect.objectContaining({ key: "researched", value: 0 }),
          expect.objectContaining({ key: "replies", value: 0 }),
        ]),
      },
    });
  });

  it("rejects unsupported report cadences", async () => {
    const response = await app.request("http://localhost/v1/reports/yearly");
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: "invalid_report_cadence",
    });
  });

  it("returns a not-found result for an unknown mission", async () => {
    const response = await app.request("http://localhost/v1/runs/missing-run");
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: "run_not_found",
    });
  });

  it("stores only a connector secret reference and keeps health fail-closed", async () => {
    const configure = await app.request(
      "http://localhost/v1/connectors/gmail/configure",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          providerAccountRef: "sender@example.com",
          secretRef: "vault://hytrax/gmail/reply",
          capabilities: ["email_send", "email_receive"],
        }),
      },
    );
    expect(configure.status).toBe(200);
    expect(await configure.json()).toMatchObject({
      ok: true,
      data: {
        secretStored: false,
        status: "health_check_required",
      },
    });

    const health = await app.request(
      "http://localhost/v1/connectors/gmail/health",
      { method: "POST" },
    );
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({
      ok: true,
      data: {
        status: "needs_auth",
        ok: false,
      },
    });
  });

  it("rejects raw provider keys at the configuration boundary", async () => {
    const response = await app.request(
      "http://localhost/v1/connectors/exa/configure",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          secretRef: "sk-live-should-never-be-posted",
          capabilities: ["site_read"],
        }),
      },
    );
    expect(response.status).toBe(400);
  });

  it("does not invent an approval that does not exist", async () => {
    const response = await app.request(
      "http://localhost/v1/approvals/approval-rehai-launch/decision",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          decision: "approve",
          note: "Approved for the controlled pilot.",
        }),
      },
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: "request_failed",
    });
  });

  it("starts an autonomous mission from only a website", async () => {
    const response = await app.request("http://localhost/v1/runs/gtm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        targetUrl: "https://example.com",
      }),
    });
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({
      ok: true,
      data: {
        run: { status: "running", stage: "understand" },
        workflowInstanceId: null,
      },
    });
  });

  it("rejects non-http intelligence targets", async () => {
    const response = await app.request("http://localhost/v1/intelligence", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: "file:///etc/passwd" }),
    });
    expect(response.status).toBe(400);
  });

  it("creates a blocked draft until campaign gates are approved", async () => {
    const response = await app.request("http://localhost/v1/outreach/drafts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        recipient: {
          companyName: "Acme",
          email: "hello@acme.example",
        },
        senderName: "Manoj",
        senderCompany: "Hytrax",
        offer: "A grounded research brief.",
        callToAction: "Worth a look?",
      }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      data: { status: "blocked", policy: { result: "deny" } },
    });
  });

  it("turns an opt-out reply into a suppression recommendation", async () => {
    const response = await app.request(
      "http://localhost/v1/outreach/replies/draft",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          recipientEmail: "hello@acme.example",
          recipientCompany: "Acme",
          replyText: "Please unsubscribe me.",
          senderName: "Manoj",
          senderCompany: "Hytrax",
        }),
      },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      data: { intent: "unsubscribe", recommendedAction: "suppress" },
    });
  });

  it("accepts an inbound reply webhook without auto-sending", async () => {
    const response = await app.request(
      "http://localhost/v1/webhooks/email/reply",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          recipientEmail: "buyer@acme.example",
          recipientCompany: "Acme",
          replyText: "Can you share how the pilot works?",
          senderName: "Manoj",
          senderCompany: "Hytrax",
        }),
      },
    );
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({
      ok: true,
      data: {
        triage: { intent: "question", recommendedAction: "reply" },
        approvalId: null,
      },
    });
  });

  it("analyzes a bounded uploaded HTML export", async () => {
    const form = new FormData();
    form.append("url", "https://uploaded.example");
    form.append(
      "file",
      new File(
        [
          '<html><head><title>Uploaded site</title></head><body><h1>Signal</h1><a href="mailto:hello@uploaded.example">Contact</a></body></html>',
        ],
        "index.html",
        { type: "text/html" },
      ),
    );
    const response = await app.request(
      "http://localhost/v1/intelligence/upload",
      {
        method: "POST",
        body: form,
      },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      data: {
        title: "Uploaded site",
        contactPoints: [{ value: "hello@uploaded.example" }],
      },
    });
  });
});
