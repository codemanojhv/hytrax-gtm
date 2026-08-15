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

export const autonomousGtmPlanSchema = z.object({
  companyName: z.string().min(1),
  offerSummary: z.string().min(1),
  audience: z.string().min(1),
  icp: icpDefinitionSchema,
  searchQueries: z.array(z.string().min(3)).min(1).max(6),
  whyNow: z.array(z.string().min(1)).min(1).max(8),
  subject: z.string().min(1).max(160),
  messagePreview: z.string().min(1).max(2_000),
  callToAction: z.string().min(1).max(240),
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

export const autonomyModeSchema = z.enum([
  "copilot",
  "approval_required",
  "autonomous_safe",
]);

export const connectorCapabilitySchema = z.enum([
  "site_read",
  "social_read",
  "contact_enrich",
  "email_send",
  "email_receive",
  "crm_write",
  "calendar_write",
  "notification",
  "voice_call",
]);

export const connectorStatusSchema = z.enum([
  "connected",
  "needs_auth",
  "degraded",
  "disabled",
  "error",
  "planned",
]);

export const connectorHealthSchema = z.object({
  status: connectorStatusSchema,
  checkedAt: z.string().datetime().nullable(),
  capabilities: z.array(connectorCapabilitySchema),
  message: z.string().min(1),
  providerAccountRef: z.string().nullable().default(null),
  rateLimitRemaining: z.number().int().min(0).nullable().default(null),
});

export const connectorSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.enum([
    "research",
    "email",
    "crm",
    "social",
    "calendar",
    "voice",
    "ops",
  ]),
  description: z.string().min(1),
  capabilities: z.array(connectorCapabilitySchema).min(1),
  status: connectorStatusSchema,
  approvalMode: autonomyModeSchema,
  providerLabel: z.string().min(1),
  lastSyncAt: z.string().datetime().nullable(),
  healthMessage: z.string().min(1),
  health: connectorHealthSchema.optional(),
});

export const connectorConfigureRequestSchema = z.object({
  providerAccountRef: z.string().trim().min(1).max(240).optional(),
  secretRef: z
    .string()
    .trim()
    .min(3)
    .max(240)
    .refine(
      (value) => !/^(sk-|rk_live_|AIza|ya29\.|ghp_|xoxb-|xoxp-)/i.test(value),
      "Provide a secret-manager reference, not a raw API key or OAuth token.",
    ),
  capabilities: z.array(connectorCapabilitySchema).max(10).default([]),
});

export const approvalKindSchema = z.enum([
  "campaign_launch",
  "message_send",
  "crm_write",
  "social_action",
  "connector_auth",
  "policy_override",
]);

export const approvalRiskSchema = z.enum(["low", "medium", "high", "critical"]);

export const approvalStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "expired",
  "cancelled",
]);

export const approvalRequestSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  kind: approvalKindSchema,
  title: z.string().min(1),
  summary: z.string().min(1),
  risk: approvalRiskSchema,
  status: approvalStatusSchema,
  requestedBy: z.string().min(1),
  requestedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  requiredRole: z.enum(["owner", "admin", "reviewer", "sender"]),
  connectorId: z.string().min(1).nullable(),
  actionPreview: z.string().min(1),
  evidenceCount: z.number().int().min(0),
  decisionNote: z.string().nullable(),
  packet: z
    .object({
      audience: z.string().min(1),
      whyNow: z.array(z.string().min(1)).max(8),
      targetRoles: z.array(z.string().min(1)).max(12),
      regions: z.array(z.string().min(1)).max(12),
      selectedAccounts: z
        .array(
          z.object({
            companyName: z.string().min(1),
            companyUrl: httpUrlSchema,
            fitScore: z.number().min(0).max(100),
            fitReasons: z.array(z.string().min(1)).max(6),
            contactCount: z.number().int().min(0),
          }),
        )
        .max(25),
      subject: z.string().min(1),
      messagePreview: z.string().min(1),
      followUpCount: z.number().int().min(0).max(5),
      plannedActions: z.array(z.string().min(1)).max(12),
      blockedActions: z.array(z.string().min(1)).max(12),
      discoveryProvider: z.string().min(1),
      snapshotHash: z.string().min(1).optional(),
      messageCount: z.number().int().min(0).optional(),
      exactMessages: z
        .array(
          z.object({
            messageId: z.string().min(1),
            companyName: z.string().min(1),
            recipientName: z.string().nullable(),
            recipientEmail: z.string().email(),
            fitScore: z.number().min(0).max(100),
            evidenceIds: z.array(z.string().min(1)).max(20),
            subject: z.string().min(1),
            body: z.string().min(1),
            followUps: z
              .array(
                z.object({
                  step: z.number().int().min(1).max(5),
                  delayDays: z.number().int().min(1).max(30),
                  subject: z.string().min(1),
                  body: z.string().min(1),
                }),
              )
              .max(5),
            policyResult: policyDecisionSchema.shape.result,
            policyReasonCodes: z.array(z.string()),
          }),
        )
        .max(100)
        .optional(),
    })
    .optional(),
});

export const approvalDecisionRequestSchema = z.object({
  decision: z.enum(["approve", "reject", "cancel"]),
  note: z.string().trim().max(500).default(""),
});

export const gtmRunRequestSchema = z.object({
  targetUrl: httpUrlSchema,
  name: z.string().trim().min(1).max(120).optional(),
  goal: z.string().trim().min(1).max(500).optional(),
  regions: z
    .array(z.string().trim().min(2).max(80))
    .max(10)
    .default(["US", "IN"]),
  targetCount: z.number().int().min(1).max(10_000).default(50),
  channels: z.array(z.literal("email")).min(1).max(1).default(["email"]),
});

export const gtmRunStatusSchema = z.enum([
  "queued",
  "running",
  "waiting_approval",
  "completed",
  "failed",
  "cancelled",
]);

export const gtmRunSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  name: z.string().min(1),
  goal: z.string().min(1),
  targetUrl: httpUrlSchema,
  status: gtmRunStatusSchema,
  stage: z.enum([
    "understand",
    "research",
    "draft",
    "approval",
    "execute",
    "done",
  ]),
  progress: z.number().int().min(0).max(100),
  approvalId: z.string().min(1).nullable(),
  workflowInstanceId: z.string().min(1).nullable().default(null),
  audienceSummary: z.string().nullable().default(null),
  selectedAccountCount: z.number().int().min(0).default(0),
  selectedContactCount: z.number().int().min(0).default(0),
  lastBlocker: z.string().nullable().default(null),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const activityEventSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().datetime(),
  actor: z.enum(["agent", "human", "connector", "system"]),
  kind: z.string().min(1),
  title: z.string().min(1),
  detail: z.string().min(1),
  status: z.enum(["info", "success", "warning", "blocked"]),
});

export const dashboardMetricSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  value: z.string().min(1),
  detail: z.string().min(1),
  tone: z.enum(["lime", "blue", "amber", "rose"]),
});

export const dashboardSnapshotSchema = z.object({
  workspaceId: z.string().min(1),
  workspaceName: z.string().min(1),
  autonomyMode: autonomyModeSchema,
  metrics: z.array(dashboardMetricSchema),
  approvals: z.array(approvalRequestSchema),
  connectors: z.array(connectorSchema),
  runs: z.array(gtmRunSchema),
  activity: z.array(activityEventSchema),
  generatedAt: z.string().datetime(),
});

export const readinessCheckSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  status: z.enum(["ready", "needs_setup", "blocked", "degraded"]),
  detail: z.string().min(1),
  action: z.string().nullable().default(null),
});

export const readinessSnapshotSchema = z.object({
  workspaceId: z.string().min(1),
  status: z.enum(["ready", "needs_setup", "blocked", "degraded"]),
  checks: z.array(readinessCheckSchema),
  checkedAt: z.string().datetime(),
});

export const leadSummarySchema = z.object({
  id: z.string().min(1),
  runId: z.string().min(1),
  companyName: z.string().min(1),
  companyUrl: httpUrlSchema,
  fitScore: z.number().min(0).max(100),
  fitReasons: z.array(z.string()),
  contactCount: z.number().int().min(0),
  verifiedContactCount: z.number().int().min(0),
  evidenceCount: z.number().int().min(0),
  status: z.enum([
    "researched",
    "qualified",
    "needs_review",
    "verified",
    "approved",
    "contacted",
    "replied",
    "suppressed",
    "excluded",
  ]),
  updatedAt: z.string().datetime(),
});

export const missionEventSchema = z.object({
  id: z.string().min(1),
  runId: z.string().min(1),
  actor: z.enum(["agent", "human", "connector", "system"]),
  kind: z.string().min(1),
  title: z.string().min(1),
  detail: z.string().min(1),
  status: z.enum(["info", "success", "warning", "blocked"]),
  createdAt: z.string().datetime(),
});

export const reportMetricSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  value: z.number(),
  displayValue: z.string().min(1),
  detail: z.string().min(1),
  tone: z.enum(["lime", "blue", "amber", "rose"]),
});

export const growthReportSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  cadence: z.enum(["daily", "weekly", "monthly"]),
  periodStart: z.string().datetime(),
  periodEnd: z.string().datetime(),
  headline: z.string().min(1),
  metrics: z.array(reportMetricSchema),
  wins: z.array(z.string()).max(12),
  blockers: z.array(z.string()).max(12),
  recommendations: z.array(z.string()).max(12),
  generatedAt: z.string().datetime(),
});

export const outreachRecipientSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  companyName: z.string().trim().min(1).max(160),
  email: z.string().email(),
  country: z.string().trim().min(2).max(80).optional(),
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
export type ConnectorConfigureRequest = z.infer<
  typeof connectorConfigureRequestSchema
>;
export type SiteIntelligence = z.infer<typeof siteIntelligenceSchema>;
export type IcpDefinition = z.infer<typeof icpDefinitionSchema>;
export type AutonomousGtmPlan = z.infer<typeof autonomousGtmPlanSchema>;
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
export type AutonomyMode = z.infer<typeof autonomyModeSchema>;
export type ConnectorCapability = z.infer<typeof connectorCapabilitySchema>;
export type ConnectorStatus = z.infer<typeof connectorStatusSchema>;
export type ConnectorHealth = z.infer<typeof connectorHealthSchema>;
export type Connector = z.infer<typeof connectorSchema>;
export type ApprovalKind = z.infer<typeof approvalKindSchema>;
export type ApprovalRisk = z.infer<typeof approvalRiskSchema>;
export type ApprovalStatus = z.infer<typeof approvalStatusSchema>;
export type ApprovalRequest = z.infer<typeof approvalRequestSchema>;
export type ApprovalDecisionRequest = z.infer<
  typeof approvalDecisionRequestSchema
>;
export type GtmRunStatus = z.infer<typeof gtmRunStatusSchema>;
export type GtmRun = z.infer<typeof gtmRunSchema>;
export type GtmRunRequest = z.infer<typeof gtmRunRequestSchema>;
export type ActivityEvent = z.infer<typeof activityEventSchema>;
export type DashboardMetric = z.infer<typeof dashboardMetricSchema>;
export type DashboardSnapshot = z.infer<typeof dashboardSnapshotSchema>;
export type ReadinessCheck = z.infer<typeof readinessCheckSchema>;
export type ReadinessSnapshot = z.infer<typeof readinessSnapshotSchema>;
export type LeadSummary = z.infer<typeof leadSummarySchema>;
export type MissionEvent = z.infer<typeof missionEventSchema>;
export type ReportMetric = z.infer<typeof reportMetricSchema>;
export type GrowthReport = z.infer<typeof growthReportSchema>;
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
  recipientCountry?: string;
  senderVerified: boolean;
  suppressed: boolean;
  evidenceCount?: number;
};
