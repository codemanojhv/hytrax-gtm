import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import {
  autonomousGtmPlanSchema,
  type AutonomousGtmPlan,
  type SiteIntelligence,
} from "@hytrax/contracts";

type AiBinding = {
  run(
    model: string,
    input: Record<string, unknown>,
  ): Promise<{ response?: string } | Record<string, unknown>>;
};

type PlanningState = {
  site: SiteIntelligence;
  goal?: string;
  plan?: AutonomousGtmPlan;
};

const PlanningState = Annotation.Root({
  site: Annotation<SiteIntelligence>(),
  goal: Annotation<string | undefined>(),
  plan: Annotation<AutonomousGtmPlan | undefined>(),
});

function uniqueWords(site: SiteIntelligence): string[] {
  const common = new Set([
    "about",
    "contact",
    "privacy",
    "terms",
    "home",
    "with",
    "that",
    "from",
    "your",
    "this",
    "into",
    "more",
    "their",
  ]);
  const words = [site.title, site.description, ...site.headings]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .match(/[a-z][a-z-]{3,}/g);
  return [...new Set(words ?? [])]
    .filter((word) => !common.has(word))
    .slice(0, 10);
}

function deterministicPlan(
  site: SiteIntelligence,
  goal?: string,
): AutonomousGtmPlan {
  const companyName =
    site.title?.split(/[|—–-]/)[0]?.trim() ||
    new URL(site.canonicalUrl).hostname;
  const keywords = uniqueWords(site);
  const focus = keywords.slice(0, 4).join(" ") || "B2B services";
  const offerSummary =
    site.description?.trim() ||
    site.textPreview.slice(0, 280) ||
    `Solutions from ${companyName}`;
  const audience = `Organizations showing public need for ${focus}, led by owners, operators, partnerships, or department leaders who can evaluate a pilot.`;
  return autonomousGtmPlanSchema.parse({
    companyName,
    offerSummary,
    audience,
    icp: {
      keywords: keywords.slice(0, 8),
      targetRoles: [
        "Founder",
        "Owner",
        "Partnerships",
        "Operations",
        "Department Head",
      ],
      regions: [],
      companySignals: [
        `Publicly discusses ${keywords[0] || "the problem"}`,
        "Has an active company website",
        "Publishes a business contact route",
      ],
    },
    searchQueries: [
      `${focus} company`,
      `${focus} provider`,
      `${focus} clinic organization`,
    ],
    whyNow: [
      `The source website explicitly positions ${companyName} around ${focus}.`,
      "The employee will validate every account against public evidence before proposing contact.",
    ],
    subject: `${companyName} — relevant idea for {{company}}`,
    messagePreview: `Hi {{first_name}},\n\nI noticed {{evidence_signal}} at {{company}}. ${offerSummary}\n\nWould a short, evidence-backed pilot review be useful?\n\nIf this is not relevant, reply and I will not follow up.`,
    callToAction: goal?.trim() || "Would a 15-minute pilot review be useful?",
  });
}

const planJsonSchema = {
  type: "object",
  properties: {
    companyName: { type: "string" },
    offerSummary: { type: "string" },
    audience: { type: "string" },
    icp: {
      type: "object",
      properties: {
        keywords: { type: "array", items: { type: "string" } },
        targetRoles: { type: "array", items: { type: "string" } },
        regions: { type: "array", items: { type: "string" } },
        companySignals: { type: "array", items: { type: "string" } },
      },
      required: ["keywords", "targetRoles", "regions", "companySignals"],
    },
    searchQueries: { type: "array", items: { type: "string" } },
    whyNow: { type: "array", items: { type: "string" } },
    subject: { type: "string" },
    messagePreview: { type: "string" },
    callToAction: { type: "string" },
  },
  required: [
    "companyName",
    "offerSummary",
    "audience",
    "icp",
    "searchQueries",
    "whyNow",
    "subject",
    "messagePreview",
    "callToAction",
  ],
};

async function createPlan(
  site: SiteIntelligence,
  goal?: string,
  ai?: AiBinding,
): Promise<AutonomousGtmPlan> {
  const fallback = deterministicPlan(site, goal);
  if (!ai) return fallback;
  try {
    const response = await ai.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
      messages: [
        {
          role: "system",
          content:
            "You are a cautious B2B GTM strategist. Infer an ICP and discovery queries from supplied public website evidence. Do not invent customers, contact data, proof, outcomes, or regulated claims. Prefer business roles and public company channels. Output only the requested JSON.",
        },
        {
          role: "user",
          content: JSON.stringify({
            goal:
              goal ||
              "Find likely business customers and prepare a grounded pilot introduction.",
            website: {
              url: site.canonicalUrl,
              title: site.title,
              description: site.description,
              headings: site.headings.slice(0, 20),
              text: site.textPreview.slice(0, 6_000),
            },
          }),
        },
      ],
      response_format: { type: "json_schema", json_schema: planJsonSchema },
      temperature: 0.2,
      max_tokens: 1_600,
    });
    const raw =
      typeof response === "object" && response && "response" in response
        ? response.response
        : response;
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return autonomousGtmPlanSchema.parse(parsed);
  } catch (error) {
    const reason =
      error instanceof Error
        ? error.message.slice(0, 160)
        : "invalid model response";
    throw new Error(`ai_planning_failed: ${reason}`);
  }
}

export function createAutonomousPlanningGraph(ai?: AiBinding) {
  return new StateGraph(PlanningState)
    .addNode("inferIcpAndAudience", async (state) => ({
      plan: await createPlan(state.site, state.goal, ai),
    }))
    .addEdge(START, "inferIcpAndAudience")
    .addEdge("inferIcpAndAudience", END)
    .compile();
}

export async function runAutonomousPlanning(
  site: SiteIntelligence,
  goal?: string,
  ai?: AiBinding,
): Promise<AutonomousGtmPlan> {
  const state = await createAutonomousPlanningGraph(ai).invoke({ site, goal });
  if (!state.plan)
    throw new Error("The autonomous planning graph returned no plan");
  return state.plan;
}
