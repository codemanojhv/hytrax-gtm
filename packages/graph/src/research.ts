import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import {
  prospectResearchSchema,
  type IcpDefinition,
  type ProspectMatch,
  type ProspectResearch,
  type ResearchError,
} from "@hytrax/contracts";
import { runSiteIntelligence } from "./index.js";

type ProspectGraphState = {
  runId: string;
  candidates: string[];
  icp: IcpDefinition;
  matches?: ProspectMatch[];
  errors?: ResearchError[];
  result?: ProspectResearch;
};

const ProspectState = Annotation.Root({
  runId: Annotation<string>(),
  candidates: Annotation<string[]>(),
  icp: Annotation<IcpDefinition>(),
  matches: Annotation<ProspectMatch[] | undefined>(),
  errors: Annotation<ResearchError[] | undefined>(),
  result: Annotation<ProspectResearch | undefined>(),
});

function scoreCandidate(
  site: ProspectMatch["site"],
  icp: IcpDefinition,
): { score: number; reasons: string[] } {
  const signals = [
    ...icp.keywords,
    ...icp.targetRoles,
    ...icp.regions,
    ...icp.companySignals,
  ]
    .map((signal) => signal.toLowerCase().trim())
    .filter(Boolean);
  const haystack = [
    site.title,
    site.description,
    ...site.headings,
    site.textPreview,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const matched = [
    ...new Set(signals.filter((signal) => haystack.includes(signal))),
  ];
  if (signals.length === 0) {
    return {
      score: 0,
      reasons: ["No ICP signals were supplied; manual review is required."],
    };
  }
  return {
    score: Math.round((matched.length / new Set(signals).size) * 100),
    reasons:
      matched.length > 0
        ? matched.slice(0, 5).map((signal) => `Matched ICP signal: ${signal}`)
        : ["No supplied ICP signals were found in the public page."],
  };
}

function safeErrorMessage(error: unknown): string {
  if (!(error instanceof Error))
    return "The candidate could not be researched.";
  return error.message.slice(0, 240);
}

export function createProspectResearchGraph(fetcher: typeof fetch = fetch) {
  const graph = new StateGraph(ProspectState)
    .addNode("researchCandidates", async (state) => {
      const matches: ProspectMatch[] = [];
      const errors: ResearchError[] = [];
      const uniqueCandidates = [...new Set(state.candidates)];

      // Deliberately sequential: this first adapter is public-web research and
      // must remain within a predictable request budget. Queue fan-out is the
      // production scaling seam.
      for (const candidate of uniqueCandidates) {
        try {
          const site = await runSiteIntelligence(candidate, fetcher);
          const fit = scoreCandidate(site, state.icp);
          matches.push({
            companyUrl: site.canonicalUrl,
            companyName: site.title,
            fitScore: fit.score,
            fitReasons: fit.reasons,
            site,
            contactPoints: site.contactPoints,
          });
        } catch (error) {
          errors.push({
            candidateUrl: candidate,
            message: safeErrorMessage(error),
          });
        }
      }

      matches.sort((left, right) => right.fitScore - left.fitScore);
      return { matches, errors } satisfies Partial<ProspectGraphState>;
    })
    .addNode("complete", async (state) => {
      const result = prospectResearchSchema.parse({
        runId: state.runId,
        icp: state.icp,
        matches: state.matches ?? [],
        errors: state.errors ?? [],
        createdAt: new Date().toISOString(),
      });
      return { result } satisfies Partial<ProspectGraphState>;
    })
    .addEdge(START, "researchCandidates")
    .addEdge("researchCandidates", "complete")
    .addEdge("complete", END)
    .compile();

  return graph;
}

export async function runProspectResearch(
  candidates: string[],
  icp: IcpDefinition,
  fetcher: typeof fetch = fetch,
): Promise<ProspectResearch> {
  const graph = createProspectResearchGraph(fetcher);
  const state = await graph.invoke({
    runId: crypto.randomUUID(),
    candidates,
    icp,
  });
  if (!state.result) throw new Error("The prospect graph returned no result");
  return state.result;
}
