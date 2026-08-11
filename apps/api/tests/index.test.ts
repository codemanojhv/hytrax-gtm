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
