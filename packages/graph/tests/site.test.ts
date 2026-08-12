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

  it("uses the public reader when a Cloudflare origin returns 530", async () => {
    const calls: string[] = [];
    const result = await runSiteIntelligence(
      "https://blocked.example",
      async (input) => {
        calls.push(String(input));
        if (String(input) === "https://blocked.example") {
          return new Response("Error 1016: Origin DNS error", { status: 530 });
        }
        return new Response(
          "Title: Reader fallback\n\n# Public company\n\n[LinkedIn](https://www.linkedin.com/company/example)",
          { headers: { "content-type": "text/plain" } },
        );
      },
    );

    expect(calls).toEqual([
      "https://blocked.example",
      "https://r.jina.ai/https://blocked.example",
    ]);
    expect(result.title).toBe("Reader fallback");
    expect(result.headings).toEqual(["Public company"]);
    expect(result.socialProfiles).toContain(
      "https://www.linkedin.com/company/example",
    );
  });

  it("tries the equivalent hostname without www after a DNS 530", async () => {
    const calls: string[] = [];
    const result = await runSiteIntelligence(
      "https://www.rehai.example",
      async (input) => {
        calls.push(String(input));
        if (String(input) === "https://www.rehai.example") {
          return new Response("Error 1016", { status: 530 });
        }
        return new Response(
          "<html><head><title>Rehai</title></head><body><h1>Recovery</h1></body></html>",
          { headers: { "content-type": "text/html" } },
        );
      },
    );

    expect(calls).toEqual([
      "https://www.rehai.example",
      "https://rehai.example/",
    ]);
    expect(result.title).toBe("Rehai");
    expect(result.canonicalUrl).toBe("https://rehai.example/");
    expect(result.evidence[0]?.sourceUrl).toBe("https://rehai.example/");
  });

  it("explains a Cloudflare 530 when the reader fallback is unavailable", async () => {
    await expect(
      runSiteIntelligence("https://blocked.example", async (input) => {
        if (String(input) === "https://blocked.example") {
          return new Response("Error 1016", { status: 530 });
        }
        return new Response("unavailable", { status: 503 });
      }),
    ).rejects.toThrow("Cloudflare diagnostic 1016");
  });
});
