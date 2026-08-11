import type { CampaignPolicyInput, PolicyDecision } from "@hytrax/contracts";

const RULE_VERSION = "baseline-2026-08-11";

export function evaluateOutboundPolicy(
  input: CampaignPolicyInput,
): PolicyDecision {
  const reasonCodes: string[] = [];

  if (input.suppressed) reasonCodes.push("recipient_suppressed");
  if (!input.senderVerified) reasonCodes.push("sender_unverified");
  if (!input.campaignApproved) reasonCodes.push("campaign_not_approved");
  if (!input.recipientCountryKnown)
    reasonCodes.push("recipient_country_unknown");

  const requiresConsent =
    input.channel === "sms" ||
    input.channel === "whatsapp" ||
    input.channel === "voice";
  if (requiresConsent && !input.consent) reasonCodes.push("consent_required");

  if (input.channel === "email" && input.contactStatus !== "verified") {
    reasonCodes.push("email_not_verified");
  }

  const blocking = new Set([
    "recipient_suppressed",
    "sender_unverified",
    "campaign_not_approved",
  ]);
  if (reasonCodes.some((code) => blocking.has(code))) {
    return {
      result: "deny",
      ruleVersion: RULE_VERSION,
      reasonCodes,
      evaluatedAt: new Date().toISOString(),
    };
  }

  if (reasonCodes.length > 0) {
    return {
      result: "review",
      ruleVersion: RULE_VERSION,
      reasonCodes,
      evaluatedAt: new Date().toISOString(),
    };
  }

  return {
    result: "permit",
    ruleVersion: RULE_VERSION,
    reasonCodes: [],
    evaluatedAt: new Date().toISOString(),
  };
}
