import { describe, expect, it } from "vitest";
import { runProspectResearch } from "../src/index.js";

describe("prospect research graph", () => {
  it("scores candidates and preserves public contact evidence", async () => {
    const html = `<!doctype html><html><head><title>Acme SaaS</title><meta name="description" content="Workflow software for revenue teams"></head><body><h1>Revenue workflow automation</h1><a href="mailto:hello@acme.example">Email</a><a href="https://www.linkedin.com/company/acme">LinkedIn</a></body></html>`;
    const result = await runProspectResearch(
      ["https://acme.example"],
      {
        keywords: ["workflow"],
        targetRoles: [],
        regions: [],
        companySignals: [],
      },
      async () =>
        new Response(html, { headers: { "content-type": "text/html" } }),
    );

    expect(result.errors).toEqual([]);
    expect(result.matches[0]?.fitScore).toBe(100);
    expect(result.matches[0]?.contactPoints[0]?.value).toBe(
      "hello@acme.example",
    );
    expect(result.matches[0]?.site.socialProfiles).toContain(
      "https://www.linkedin.com/company/acme",
    );
  });
});
