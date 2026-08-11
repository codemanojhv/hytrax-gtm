import { z } from "zod";

export const httpUrlSchema = z
  .string()
  .url()
  .refine(
    (value) => value.startsWith("https://") || value.startsWith("http://"),
    {
      message: "Only HTTP(S) URLs are supported",
    },
  );

export const intelligenceRequestSchema = z.object({
  url: httpUrlSchema,
  maxPages: z.number().int().min(1).max(500).default(1),
});

export const evidenceRefSchema = z.object({
  id: z.string(),
  sourceUrl: httpUrlSchema,
  sourceType: z.enum([
    "website",
    "document",
    "search",
    "social",
    "provider",
    "user",
  ]),
  capturedAt: z.string().datetime(),
  contentHash: z.string(),
  excerpt: z.string().optional(),
  confidence: z.number().min(0).max(1),
});

export const contactPointSchema = z.object({
  type: z.enum(["business_email", "business_phone", "social"]),
  value: z.string().min(1),
  status: z.enum([
    "verified",
    "accept_all",
    "unverified",
    "invalid",
    "suppressed",
    "consent_required",
  ]),
  evidence: z.array(evidenceRefSchema),
});

export const siteIntelligenceSchema = z.object({
  runId: z.string(),
  url: httpUrlSchema,
  canonicalUrl: httpUrlSchema,
  title: z.string().nullable(),
  description: z.string().nullable(),
  headings: z.array(z.string()),
  links: z.array(httpUrlSchema),
  socialProfiles: z.array(httpUrlSchema),
  contactPoints: z.array(contactPointSchema),
  textPreview: z.string(),
  evidence: z.array(evidenceRefSchema),
  createdAt: z.string().datetime(),
});

export const policyDecisionSchema = z.object({
  result: z.enum(["permit", "review", "deny"]),
  ruleVersion: z.string(),
  reasonCodes: z.array(z.string()),
  evaluatedAt: z.string().datetime(),
});

export const icpDefinitionSchema = z.object({
  keywords: z.array(z.string().trim().min(1).max(80)).max(25).default([]),
  targetRoles: z.array(z.string().trim().min(1).max(80)).max(25).default([]),
  regions: z.array(z.string().trim().min(1).max(80)).max(25).default([]),
  companySignals: z
    .array(z.string().trim().min(1).max(120))
    .max(25)
    .default([]),
});

export const prospectResearchRequestSchema = z.object({
  candidates: z.array(httpUrlSchema).min(1).max(25),
  icp: icpDefinitionSchema.default({}),
});

export const prospectMatchSchema = z.object({
  companyUrl: httpUrlSchema,
  companyName: z.string().nullable(),
  fitScore: z.number().min(0).max(100),
  fitReasons: z.array(z.string()),
  site: siteIntelligenceSchema,
  contactPoints: z.array(contactPointSchema),
});

export const researchErrorSchema = z.object({
  candidateUrl: httpUrlSchema,
  message: z.string().min(1),
});

export const prospectResearchSchema = z.object({
  runId: z.string(),
  icp: icpDefinitionSchema,
  matches: z.array(prospectMatchSchema),
  errors: z.array(researchErrorSchema),
  createdAt: z.string().datetime(),
});

export const reachJobSchema = z.object({
  jobId: z.string().min(1),
  action: z.enum(["read_public", "social_search"]),
  targetUrl: httpUrlSchema,
  provider: z.string().min(1),
  requestedBy: z.string().min(1),
  expiresAt: z.string().datetime(),
});

export const reachEvidenceSchema = z.object({
  sourceUrl: httpUrlSchema,
  sourceType: z.enum(["website", "social", "search"]),
  capturedAt: z.string().datetime(),
  content: z.string(),
  contentHash: z.string(),
});

export const outreachRecipientSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  companyName: z.string().trim().min(1).max(160),
  email: z.string().email(),
  contactStatus: contactPointSchema.shape.status.default("unverified"),
  recipientCountryKnown: z.boolean().default(false),
  consent: z.boolean().default(false),
  suppressed: z.boolean().default(false),
});

export const outreachDraftRequestSchema = z.object({
  recipient: outreachRecipientSchema,
  senderName: z.string().trim().min(1).max(120),
  senderCompany: z.string().trim().min(1).max(160),
  offer: z.string().trim().min(1).max(500),
  proofPoints: z.array(z.string().trim().min(1).max(240)).max(5).default([]),
  callToAction: z.string().trim().min(1).max(240),
  campaignApproved: z.boolean().default(false),
  senderVerified: z.boolean().default(false),
  evidence: z.array(evidenceRefSchema).max(10).default([]),
});

export const followUpStepSchema = z.object({
  step: z.number().int().min(1).max(5),
  delayDays: z.number().int().min(1).max(30),
  subject: z.string().min(1),
  body: z.string().min(1),
});

export const outreachDraftSchema = z.object({
  draftId: z.string(),
  channel: z.literal("email"),
  to: z.string().email(),
  subject: z.string().min(1),
  body: z.string().min(1),
  followUps: z.array(followUpStepSchema),
  policy: policyDecisionSchema,
  status: z.enum(["ready", "needs_review", "blocked"]),
  createdAt: z.string().datetime(),
});

export const outreachReplyRequestSchema = z.object({
  recipientEmail: z.string().email(),
  recipientName: z.string().trim().max(120).optional(),
  recipientCompany: z.string().trim().min(1).max(160),
  replyText: z.string().trim().min(1).max(20_000),
  senderName: z.string().trim().min(1).max(120),
  senderCompany: z.string().trim().min(1).max(160),
  knowledgeBase: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
});

export const outreachReplyDraftSchema = z.object({
  replyId: z.string(),
  intent: z.enum([
    "positive",
    "question",
    "not_now",
    "unsubscribe",
    "out_of_office",
    "unknown",
  ]),
  recommendedAction: z.enum(["reply", "review", "suppress", "ignore"]),
  unsubscribeDetected: z.boolean(),
  suggestedReply: z.string().nullable(),
  requiresHumanReview: z.boolean(),
  createdAt: z.string().datetime(),
});

export type IntelligenceRequest = z.infer<typeof intelligenceRequestSchema>;
export type EvidenceRef = z.infer<typeof evidenceRefSchema>;
export type SiteIntelligence = z.infer<typeof siteIntelligenceSchema>;
export type IcpDefinition = z.infer<typeof icpDefinitionSchema>;
export type ProspectResearchRequest = z.infer<
  typeof prospectResearchRequestSchema
>;
export type ProspectMatch = z.infer<typeof prospectMatchSchema>;
export type ProspectResearch = z.infer<typeof prospectResearchSchema>;
export type ResearchError = z.infer<typeof researchErrorSchema>;
export type ContactPoint = z.infer<typeof contactPointSchema>;
export type PolicyDecision = z.infer<typeof policyDecisionSchema>;
export type ReachJob = z.infer<typeof reachJobSchema>;
export type ReachEvidence = z.infer<typeof reachEvidenceSchema>;
export type OutreachDraftRequest = z.infer<typeof outreachDraftRequestSchema>;
export type OutreachDraft = z.infer<typeof outreachDraftSchema>;
export type OutreachReplyRequest = z.infer<typeof outreachReplyRequestSchema>;
export type OutreachReplyDraft = z.infer<typeof outreachReplyDraftSchema>;

export type CampaignPolicyInput = {
  channel: "email" | "sms" | "whatsapp" | "voice" | "social";
  contactStatus: ContactPoint["status"];
  campaignApproved: boolean;
  consent?: boolean;
  recipientCountryKnown: boolean;
  senderVerified: boolean;
  suppressed: boolean;
};
