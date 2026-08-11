import { describe, expect, it } from "vitest";
import { runSiteIntelligence } from "../src/index.js";

describe("site intelligence graph", () => {
  it("extracts evidence, headings, links, and social profiles", async () => {
    const html = `<!doctype html><html><head><title>Acme</title><meta name="description" content="Tools for teams"></head><body><h1>Work better</h1><a href="https://www.linkedin.com/company/acme">LinkedIn</a><p>Hello team.</p></body></html>`;
    const result = await runSiteIntelligence(
      "https://example.com",
      async () =>
        new Response(html, { headers: { "content-type": "text/html" } }),
    );
    expect(result.title).toBe("Acme");
    expect(result.headings).toEqual(["Work better"]);
    expect(result.socialProfiles).toContain(
      "https://www.linkedin.com/company/acme",
    );
    expect(result.evidence[0]?.sourceType).toBe("website");
  });
});
