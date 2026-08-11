"use client";

import { useState } from "react";
import type {
  OutreachDraft,
  ProspectResearch,
  SiteIntelligence,
} from "@hytrax/contracts";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787";

export default function HomePage() {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<SiteIntelligence | null>(null);
  const [research, setResearch] = useState<ProspectResearch | null>(null);
  const [draft, setDraft] = useState<OutreachDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [researching, setResearching] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [candidateUrls, setCandidateUrls] = useState("");
  const [icpKeywords, setIcpKeywords] = useState("");
  const [uploadSourceUrl, setUploadSourceUrl] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [recipientFirstName, setRecipientFirstName] = useState("");
  const [recipientCompany, setRecipientCompany] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [senderName, setSenderName] = useState("");
  const [senderCompany, setSenderCompany] = useState("");
  const [offer, setOffer] = useState("");
  const [callToAction, setCallToAction] = useState("");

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
    setResult(null);
    try {
      const response = await fetch(`${apiUrl}/v1/intelligence`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, maxPages: 1 }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        data?: SiteIntelligence;
        message?: string;
      };
      if (!response.ok || !payload.ok || !payload.data)
        throw new Error(payload.message ?? "The intelligence run failed");
      setResult(payload.data);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The intelligence run failed",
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
      const response = await fetch(`${apiUrl}/v1/research/prospects`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          candidates: splitValues(candidateUrls),
          icp: { keywords: splitValues(icpKeywords) },
        }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        data?: ProspectResearch;
        message?: string;
      };
      if (!response.ok || !payload.ok || !payload.data)
        throw new Error(payload.message ?? "The research run failed");
      setResearch(payload.data);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "The research run failed",
      );
    } finally {
      setResearching(false);
    }
  }

  async function uploadHtml(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!uploadFile) {
      setError("Choose one HTML file first.");
      return;
    }
    setUploading(true);
    setError(null);
    setResult(null);
    try {
      const form = new FormData();
      form.append("url", uploadSourceUrl || url);
      form.append("file", uploadFile);
      const response = await fetch(`${apiUrl}/v1/intelligence/upload`, {
        method: "POST",
        body: form,
      });
      const payload = (await response.json()) as {
        ok: boolean;
        data?: SiteIntelligence;
        message?: string;
      };
      if (!response.ok || !payload.ok || !payload.data)
        throw new Error(payload.message ?? "The upload could not be analyzed");
      setResult(payload.data);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The upload could not be analyzed",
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
      const response = await fetch(`${apiUrl}/v1/outreach/drafts`, {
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
          proofPoints: result?.headings.slice(0, 3) ?? [],
          callToAction,
          campaignApproved: false,
          senderVerified: false,
          evidence: result?.evidence ?? [],
        }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        data?: OutreachDraft;
        message?: string;
      };
      if (!response.ok || !payload.ok || !payload.data)
        throw new Error(payload.message ?? "The draft could not be created");
      setDraft(payload.data);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The draft could not be created",
      );
    } finally {
      setDrafting(false);
    }
  }

  return (
    <main className="shell">
      <nav className="nav">
        <span className="brand">
          HYTRAX <i>GTM</i>
        </span>
        <span className="nav-note">
          Company intelligence, grounded in evidence
        </span>
      </nav>

      <section className="hero">
        <div className="eyebrow">FIRST VERTICAL SLICE · SITE INTELLIGENCE</div>
        <h1>
          Turn a website into a<br />
          <em>reliable sales brief.</em>
        </h1>
        <p className="lede">
          Enter a public company site. Hytrax extracts the language, signals,
          and social presence that a future research agent can use—without
          inventing facts.
        </p>

        <form onSubmit={analyzeSite} className="analyze-form">
          <label htmlFor="site-url">Website URL</label>
          <div className="input-row">
            <input
              id="site-url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://yourcompany.com"
              type="url"
              required
            />
            <button type="submit" disabled={loading}>
              {loading ? "Reading…" : "Understand site"}
            </button>
          </div>
          <small>
            Only public HTTP(S) pages are read in this local slice. No
            credentials or browser cookies are used.
          </small>
        </form>
        <form className="upload-strip" onSubmit={uploadHtml}>
          <div>
            <label htmlFor="website-file">Or upload an HTML export</label>
            <input
              id="website-file"
              type="file"
              accept=".html,.htm,.xhtml,text/html,application/xhtml+xml"
              onChange={(event) =>
                setUploadFile(event.target.files?.[0] ?? null)
              }
              required
            />
          </div>
          <div>
            <label htmlFor="upload-source-url">Original public URL</label>
            <input
              id="upload-source-url"
              value={uploadSourceUrl}
              onChange={(event) => setUploadSourceUrl(event.target.value)}
              placeholder="https://yourcompany.com"
              type="url"
              required
            />
          </div>
          <button type="submit" disabled={uploading}>
            {uploading ? "Reading upload…" : "Understand upload"}
          </button>
          <small>
            HTML only, max 5 MB. Uploaded bytes are not stored in this slice.
          </small>
        </form>
      </section>

      {error && <div className="notice error">{error}</div>}

      {result && (
        <section className="result-grid">
          <div className="result-main panel">
            <div className="panel-kicker">COMPANY SIGNALS</div>
            <h2>{result.title ?? result.canonicalUrl}</h2>
            {result.description && (
              <p className="description">{result.description}</p>
            )}
            <div className="signal-list">
              {result.headings.map((heading) => (
                <span key={heading} className="chip">
                  {heading}
                </span>
              ))}
            </div>
            <div className="text-preview">{result.textPreview}</div>
          </div>
          <aside className="result-side panel">
            <div className="panel-kicker">PUBLIC PRESENCE</div>
            <p className="metric">
              {result.socialProfiles.length}
              <span> social profiles</span>
            </p>
            <ul className="link-list">
              {result.socialProfiles.length === 0 && (
                <li>No social links found on the page.</li>
              )}
              {result.socialProfiles.map((profile) => (
                <li key={profile}>
                  <a href={profile} target="_blank" rel="noreferrer">
                    {new URL(profile).hostname}
                  </a>
                </li>
              ))}
            </ul>
            <p className="metric secondary-metric">
              {result.contactPoints.length}
              <span> public contact links</span>
            </p>
            {result.contactPoints.length > 0 && (
              <ul className="link-list">
                {result.contactPoints.map((contact) => (
                  <li key={`${contact.type}:${contact.value}`}>
                    {contact.type.replace("business_", "")}: {contact.value}
                  </li>
                ))}
              </ul>
            )}
            <div className="evidence">
              <strong>Evidence captured</strong>
              <br />
              {result.evidence[0]?.sourceUrl}
              <br />
              <span>
                {result.evidence[0]?.confidence
                  ? `${Math.round(result.evidence[0].confidence * 100)}% confidence`
                  : ""}
              </span>
            </div>
          </aside>
        </section>
      )}

      <section className="workspace-grid">
        <form className="panel compact-form" onSubmit={researchCandidates}>
          <div className="panel-kicker">RESEARCH QUEUE</div>
          <h2>Find likely customers.</h2>
          <p className="description">
            Add public candidate sites and a few ICP signals. Every match keeps
            its source page and contact evidence attached.
          </p>
          <label htmlFor="candidate-urls">Candidate URLs</label>
          <textarea
            id="candidate-urls"
            value={candidateUrls}
            onChange={(event) => setCandidateUrls(event.target.value)}
            placeholder={"https://candidate-one.com\nhttps://candidate-two.com"}
            required
          />
          <label htmlFor="icp-keywords">ICP signals</label>
          <input
            id="icp-keywords"
            value={icpKeywords}
            onChange={(event) => setIcpKeywords(event.target.value)}
            placeholder="workflow, revenue team, SaaS"
          />
          <button type="submit" disabled={researching}>
            {researching ? "Researching…" : "Research candidates"}
          </button>
        </form>

        <form className="panel compact-form" onSubmit={draftOutreach}>
          <div className="panel-kicker">REVIEWABLE OUTREACH</div>
          <h2>Write the first email.</h2>
          <p className="description">
            Drafts are never sent here. Approval, verified identity, and policy
            checks remain explicit gates.
          </p>
          <div className="two-inputs">
            <div>
              <label htmlFor="recipient-name">First name</label>
              <input
                id="recipient-name"
                value={recipientFirstName}
                onChange={(event) => setRecipientFirstName(event.target.value)}
                placeholder="Riya"
              />
            </div>
            <div>
              <label htmlFor="recipient-company">Company</label>
              <input
                id="recipient-company"
                value={recipientCompany}
                onChange={(event) => setRecipientCompany(event.target.value)}
                placeholder="Acme"
                required
              />
            </div>
          </div>
          <label htmlFor="recipient-email">Business email</label>
          <input
            id="recipient-email"
            value={recipientEmail}
            onChange={(event) => setRecipientEmail(event.target.value)}
            placeholder="riya@acme.com"
            type="email"
            required
          />
          <div className="two-inputs">
            <div>
              <label htmlFor="sender-name">Your name</label>
              <input
                id="sender-name"
                value={senderName}
                onChange={(event) => setSenderName(event.target.value)}
                placeholder="Your name"
                required
              />
            </div>
            <div>
              <label htmlFor="sender-company">Your company</label>
              <input
                id="sender-company"
                value={senderCompany}
                onChange={(event) => setSenderCompany(event.target.value)}
                placeholder="Your company"
                required
              />
            </div>
          </div>
          <label htmlFor="offer">Offer</label>
          <textarea
            id="offer"
            value={offer}
            onChange={(event) => setOffer(event.target.value)}
            placeholder="We help revenue teams turn public signals into a focused pipeline."
            required
          />
          <label htmlFor="call-to-action">Call to action</label>
          <input
            id="call-to-action"
            value={callToAction}
            onChange={(event) => setCallToAction(event.target.value)}
            placeholder="Would a 15-minute review be useful?"
            required
          />
          <button type="submit" disabled={drafting}>
            {drafting ? "Writing…" : "Create policy-checked draft"}
          </button>
        </form>
      </section>

      {research && (
        <section className="panel output-panel">
          <div className="panel-kicker">RESEARCH RESULTS</div>
          <h2>{research.matches.length} potential matches</h2>
          {research.matches.map((match) => (
            <div className="match-row" key={match.companyUrl}>
              <div>
                <strong>{match.companyName ?? match.companyUrl}</strong>
                <small>{match.companyUrl}</small>
              </div>
              <span className="score">{match.fitScore}% fit</span>
            </div>
          ))}
          {research.errors.length > 0 && (
            <small>{research.errors.length} candidate(s) need review.</small>
          )}
        </section>
      )}

      {draft && (
        <section className="panel output-panel">
          <div className="panel-kicker">DRAFT STATUS: {draft.status}</div>
          <h2>{draft.subject}</h2>
          <p className="draft-body">{draft.body}</p>
          <div className="evidence">
            Policy: <strong>{draft.policy.result}</strong> ·{" "}
            {draft.policy.reasonCodes.length > 0
              ? draft.policy.reasonCodes.join(", ")
              : "all baseline checks passed"}
          </div>
        </section>
      )}

      <footer>
        Follow-up replies are triaged into drafts and suppression actions; no
        email, social message, or voice call is sent without an approved
        connector.
      </footer>
    </main>
  );
}
