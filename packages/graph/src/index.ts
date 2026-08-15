import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type {
  ContactPoint,
  EvidenceRef,
  SiteIntelligence,
} from "@hytrax/contracts";

type SiteGraphState = {
  runId: string;
  url: string;
  html?: string;
  fetchedUrl?: string;
  result?: SiteIntelligence;
};

const SiteState = Annotation.Root({
  runId: Annotation<string>(),
  url: Annotation<string>(),
  html: Annotation<string | undefined>(),
  fetchedUrl: Annotation<string | undefined>(),
  result: Annotation<SiteIntelligence | undefined>(),
});

function makeId(prefix: string, value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(16)}`;
}

function stripMarkup(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function readerMarkdownToHtml(markdown: string): string {
  const title =
    markdown.match(/^Title:\s*(.+)$/im)?.[1]?.trim() ?? "Public site";
  const body = markdown
    .split(/\r?\n/)
    .map((line) => {
      const heading = line.match(/^\s*(#{1,3})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        const level = heading[1].length;
        return `<h${level}>${escapeHtml(heading[2])}</h${level}>`;
      }
      const content = escapeHtml(line)
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
        .replace(/(^|\s)(https?:\/\/[^\s<]+)/g, '$1<a href="$2">$2</a>');
      return content.trim() ? `<p>${content}</p>` : "";
    })
    .filter(Boolean)
    .join("");
  return `<html><head><title>${escapeHtml(title)}</title></head><body>${body}</body></html>`;
}

function cloudflareDiagnostic(body: string): string {
  const code = body.match(/\b(10\d{2}|11\d{2}|12\d{2})\b/)?.[1];
  return code ? ` (Cloudflare diagnostic ${code})` : "";
}

function withoutWww(url: string): string | null {
  const parsed = new URL(url);
  if (!parsed.hostname.toLowerCase().startsWith("www.")) return null;
  parsed.hostname = parsed.hostname.slice(4);
  return parsed.toString();
}

async function fetchWithReaderFallback(
  url: string,
  fetcher: typeof fetch,
): Promise<string | null> {
  const readerResponse = await fetcher(`https://r.jina.ai/${url}`, {
    headers: {
      accept: "text/plain",
      "user-agent": "HytraxGTM/0.1 (+public-site-intelligence)",
    },
    redirect: "follow",
  });
  if (!readerResponse.ok) return null;
  const markdown = (await readerResponse.text()).slice(0, 5_000_000);
  return readerMarkdownToHtml(markdown);
}

async function fetchPublicWithValidatedRedirects(
  url: string,
  fetcher: typeof fetch,
  maxRedirects = 5,
): Promise<{ response: Response; fetchedUrl: string }> {
  let currentUrl = url;
  assertPublicUrl(currentUrl);
  for (
    let redirectCount = 0;
    redirectCount <= maxRedirects;
    redirectCount += 1
  ) {
    const response = await fetcher(currentUrl, {
      headers: { "user-agent": "HytraxGTM/0.1 (+public-site-intelligence)" },
      redirect: "manual",
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) {
      return { response, fetchedUrl: currentUrl };
    }
    const location = response.headers.get("location");
    if (!location) return { response, fetchedUrl: currentUrl };
    const nextUrl = new URL(location, currentUrl).toString();
    assertPublicUrl(nextUrl);
    currentUrl = nextUrl;
  }
  throw new Error("Too many redirects while reading public evidence");
}

function assertPublicUrl(value: string): void {
  const parsed = new URL(value);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only public HTTP(S) URLs can be fetched");
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed");
  }
  const hostname = parsed.hostname.toLowerCase().replace(/[\[\]]/g, "");
  const blockedNames = new Set([
    "localhost",
    "localhost.localdomain",
    "metadata.google.internal",
    "metadata",
  ]);
  if (
    blockedNames.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname === "::1" ||
    hostname.startsWith("127.") ||
    hostname.startsWith("10.") ||
    hostname.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname) ||
    hostname === "0.0.0.0" ||
    hostname.startsWith("169.254.") ||
    hostname.startsWith("fc") ||
    hostname.startsWith("fd") ||
    hostname.startsWith("fe80:")
  ) {
    throw new Error("Private or link-local targets are not allowed");
  }
}

function readMeta(html: string, name: string): string | null {
  const pattern = new RegExp(
    `<meta[^>]+(?:name|property)=["']${name}["'][^>]+content=["']([^"']+)["'][^>]*>`,
    "i",
  );
  const reversePattern = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${name}["'][^>]*>`,
    "i",
  );
  return html.match(pattern)?.[1] ?? html.match(reversePattern)?.[1] ?? null;
}

function extractLinks(html: string, baseUrl: string): string[] {
  const values = [...html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>/gi)].map(
    (match) => match[1],
  );
  const links = new Set<string>();
  for (const value of values) {
    try {
      const absolute = new URL(value, baseUrl);
      if (absolute.protocol === "http:" || absolute.protocol === "https:")
        links.add(absolute.toString());
    } catch {
      // Ignore malformed links; the source page is untrusted input.
    }
  }
  return [...links].slice(0, 100);
}

function extractHeadings(html: string): string[] {
  return [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)]
    .map((match) => stripMarkup(match[1]))
    .filter(Boolean)
    .slice(0, 30);
}

function extractSocialProfiles(links: string[]): string[] {
  const domains = [
    "linkedin.com",
    "x.com",
    "twitter.com",
    "facebook.com",
    "instagram.com",
    "youtube.com",
    "github.com",
  ];
  return links.filter((link) => {
    try {
      const host = new URL(link).hostname.toLowerCase();
      return domains.some(
        (domain) => host === domain || host.endsWith(`.${domain}`),
      );
    } catch {
      return false;
    }
  });
}

function extractContactPoints(
  html: string,
  sourceUrl: string,
  evidence: EvidenceRef,
): ContactPoint[] {
  const contacts = new Map<string, ContactPoint>();
  for (const match of html.matchAll(
    /<a[^>]+href=["'](mailto:|tel:)([^"']+)["'][^>]*>/gi,
  )) {
    const kind =
      match[1].toLowerCase() === "mailto:"
        ? "business_email"
        : "business_phone";
    let value: string;
    try {
      value = decodeURIComponent(match[2]).split(/[?#]/)[0].trim();
    } catch {
      continue;
    }
    if (!value || (kind === "business_email" && !value.includes("@"))) continue;
    const key = `${kind}:${value.toLowerCase()}`;
    contacts.set(key, {
      type: kind,
      value,
      status: "unverified",
      evidence: [
        {
          ...evidence,
          id: `${evidence.id}-${kind}-${contacts.size}`,
          sourceUrl,
          excerpt: `Public contact link: ${value}`,
        },
      ],
    });
  }
  return [...contacts.values()].slice(0, 20);
}

async function buildEvidence(url: string, text: string): Promise<EvidenceRef> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  const contentHash = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return {
    id: makeId("evidence", url),
    sourceUrl: url,
    sourceType: "website",
    capturedAt: new Date().toISOString(),
    contentHash,
    excerpt: text.slice(0, 500),
    confidence: 0.85,
  };
}

export async function extractSiteIntelligence(
  url: string,
  html: string,
  runId: string,
  fetchedUrl = url,
): Promise<SiteIntelligence> {
  const text = stripMarkup(html);
  const links = extractLinks(html, fetchedUrl);
  const evidence = await buildEvidence(fetchedUrl, text);
  const contactPoints = extractContactPoints(html, fetchedUrl, evidence);
  return {
    runId,
    url,
    canonicalUrl: (() => {
      const canonical = html.match(
        /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["'][^>]*>/i,
      )?.[1];
      try {
        const parsed = new URL(canonical ?? fetchedUrl, fetchedUrl);
        return parsed.protocol === "http:" || parsed.protocol === "https:"
          ? parsed.toString()
          : url;
      } catch {
        return url;
      }
    })(),
    title: html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? null,
    description: readMeta(html, "description"),
    headings: extractHeadings(html),
    links,
    socialProfiles: extractSocialProfiles(links),
    contactPoints,
    textPreview: text.slice(0, 2000),
    evidence: [evidence],
    createdAt: new Date().toISOString(),
  };
}

export function createSiteIntelligenceGraph(fetcher: typeof fetch = fetch) {
  const graph = new StateGraph(SiteState)
    .addNode("fetchSite", async (state) => {
      assertPublicUrl(state.url);
      const fetched = await fetchPublicWithValidatedRedirects(
        state.url,
        fetcher,
      );
      const response = fetched.response;
      if (!response.ok) {
        const body = (await response.text()).slice(0, 20_000);
        if (response.status === 530) {
          try {
            const alternateUrl = withoutWww(state.url);
            if (alternateUrl) {
              const alternate = await fetchPublicWithValidatedRedirects(
                alternateUrl,
                fetcher,
              );
              const alternateResponse = alternate.response;
              if (alternateResponse.ok) {
                const alternateContentType =
                  alternateResponse.headers.get("content-type") ?? "";
                if (
                  alternateContentType.includes("text/html") ||
                  alternateContentType.includes("application/xhtml+xml")
                ) {
                  return {
                    html: (await alternateResponse.text()).slice(0, 5_000_000),
                    fetchedUrl: alternate.fetchedUrl,
                  };
                }
              }
            }
            const fallbackHtml = await fetchWithReaderFallback(
              state.url,
              fetcher,
            );
            if (fallbackHtml) return { html: fallbackHtml };
          } catch {
            // Keep the direct-site diagnostic below when the public reader is unavailable.
          }
          throw new Error(
            `The site returned Cloudflare HTTP 530${cloudflareDiagnostic(body)}. ` +
              "Cloudflare could not resolve its origin from the Worker. " +
              "Check the target site's DNS/Cloudflare setup, or upload an HTML export instead.",
          );
        }
        throw new Error(`Site returned HTTP ${response.status}`);
      }
      const contentType = response.headers.get("content-type") ?? "";
      if (
        !contentType.includes("text/html") &&
        !contentType.includes("application/xhtml+xml")
      ) {
        throw new Error("The URL did not return HTML");
      }
      const html = (await response.text()).slice(0, 5_000_000);
      return {
        html,
        fetchedUrl: fetched.fetchedUrl,
      } satisfies Partial<SiteGraphState>;
    })
    .addNode("extract", async (state) => {
      if (!state.html) throw new Error("Missing fetched HTML");
      const result = await extractSiteIntelligence(
        state.url,
        state.html,
        state.runId,
        state.fetchedUrl ?? state.url,
      );
      return { result } satisfies Partial<SiteGraphState>;
    })
    .addEdge(START, "fetchSite")
    .addEdge("fetchSite", "extract")
    .addEdge("extract", END)
    .compile();

  return graph;
}

export async function runSiteIntelligence(
  url: string,
  fetcher: typeof fetch = fetch,
): Promise<SiteIntelligence> {
  const graph = createSiteIntelligenceGraph(fetcher);
  const state = await graph.invoke({ runId: crypto.randomUUID(), url });
  if (!state.result)
    throw new Error("The intelligence graph returned no result");
  return state.result;
}

export async function runSiteIntelligenceFromHtml(
  url: string,
  html: string,
): Promise<SiteIntelligence> {
  assertPublicUrl(url);
  return extractSiteIntelligence(
    url,
    html.slice(0, 5_000_000),
    crypto.randomUUID(),
    url,
  );
}

export {
  createProspectResearchGraph,
  runProspectResearch,
} from "./research.js";

export { createOutreachDraft, draftOutreachReply } from "./outreach.js";
export {
  createAutonomousPlanningGraph,
  runAutonomousPlanning,
} from "./autonomous.js";
