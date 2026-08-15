import {
  outreachDraftSchema,
  outreachReplyDraftSchema,
  type OutreachDraft,
  type OutreachDraftRequest,
  type OutreachReplyDraft,
  type OutreachReplyRequest,
} from "@hytrax/contracts";
import { evaluateOutboundPolicy } from "@hytrax/policy";

function firstSentence(value: string): string {
  const sentence = value.split(/[.!?]/, 1)[0]?.trim() ?? value.trim();
  return sentence.length > 80 ? `${sentence.slice(0, 77)}...` : sentence;
}

function recipientGreeting(input: OutreachDraftRequest): string {
  return input.recipient.firstName ?? "there";
}

export function createOutreachDraft(
  input: OutreachDraftRequest,
): OutreachDraft {
  const policy = evaluateOutboundPolicy({
    channel: "email",
    contactStatus: input.recipient.contactStatus,
    campaignApproved: input.campaignApproved,
    recipientCountryKnown: input.recipient.recipientCountryKnown,
    recipientCountry: input.recipient.country,
    senderVerified: input.senderVerified,
    suppressed: input.recipient.suppressed,
    evidenceCount: input.evidence.length,
  });
  const greeting = recipientGreeting(input);
  const proof =
    input.proofPoints.length && input.evidence.length
      ? `\n\nA few relevant signals:\n${input.proofPoints
          .map((point) => `- ${point}`)
          .join("\n")}`
      : "";
  const subject = `A relevant idea for ${input.recipient.companyName}`;
  const body = [
    `Hi ${greeting},`,
    "",
    `I’m ${input.senderName} from ${input.senderCompany}. ${input.offer}`,
    proof,
    "",
    `${input.callToAction}`,
    "",
    "If this is not relevant, just say so and I will not follow up.",
    "",
    `Best,\n${input.senderName}`,
  ].join("\n");
  const followUps = [
    {
      step: 1,
      delayDays: 3,
      subject: `Re: ${subject}`,
      body: `Hi ${greeting},\n\nI wanted to make sure this did not get buried. ${input.callToAction}\n\nBest,\n${input.senderName}`,
    },
    {
      step: 2,
      delayDays: 7,
      subject: `Re: ${subject}`,
      body: `Hi ${greeting},\n\nI’ll close the loop here. If improving ${firstSentence(input.offer).toLowerCase()} is on your roadmap, I’m happy to share a concise example.\n\nBest,\n${input.senderName}`,
    },
  ];
  return outreachDraftSchema.parse({
    draftId: crypto.randomUUID(),
    channel: "email",
    to: input.recipient.email,
    subject,
    body,
    followUps,
    policy,
    status:
      policy.result === "permit"
        ? "ready"
        : policy.result === "review"
          ? "needs_review"
          : "blocked",
    createdAt: new Date().toISOString(),
  });
}

function classifyReply(text: string): OutreachReplyDraft["intent"] {
  const normalized = text.toLowerCase();
  if (
    /(unsubscribe|remove me|stop emailing|do not contact|don't contact)/i.test(
      normalized,
    )
  )
    return "unsubscribe";
  if (/(out of office|ooo|on leave|returning on)/i.test(normalized))
    return "out_of_office";
  if (
    /(not now|not a priority|next quarter|circle back|maybe later|not interested|no thanks|pass)/i.test(
      normalized,
    )
  )
    return "not_now";
  if (
    /(interested|sounds good|let's talk|lets talk|book|schedule|\byes\b)/i.test(
      normalized,
    )
  )
    return "positive";
  if (
    text.includes("?") ||
    /(how|what|when|where|which|can you)/i.test(normalized)
  )
    return "question";
  return "unknown";
}

export function draftOutreachReply(
  input: OutreachReplyRequest,
): OutreachReplyDraft {
  const intent = classifyReply(input.replyText);
  const unsubscribeDetected = intent === "unsubscribe";
  const verifiedContext = input.knowledgeBase[0]
    ? `\n\nVerified context: ${input.knowledgeBase[0]}`
    : "";
  const suggestedReply = unsubscribeDetected
    ? null
    : intent === "out_of_office"
      ? ""
      : `Hi ${input.recipientName ?? "there"},\n\nThanks for getting back to me. I’ll keep this grounded in what we can verify and follow up with the next useful detail.\n\nBest,\n${input.senderName}`;
  const finalSuggestedReply =
    suggestedReply && verifiedContext
      ? `${suggestedReply}${verifiedContext}`
      : suggestedReply;
  const recommendedAction = unsubscribeDetected
    ? "suppress"
    : intent === "out_of_office"
      ? "ignore"
      : intent === "unknown"
        ? "review"
        : "reply";
  return outreachReplyDraftSchema.parse({
    replyId: crypto.randomUUID(),
    intent,
    recommendedAction,
    unsubscribeDetected,
    suggestedReply: finalSuggestedReply,
    requiresHumanReview:
      recommendedAction === "reply" || recommendedAction === "review",
    createdAt: new Date().toISOString(),
  });
}
