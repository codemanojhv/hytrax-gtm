import { describe, expect, it } from "vitest";
import { createOutreachDraft, draftOutreachReply } from "../src/index.js";

describe("outreach safety seams", () => {
  it("does not mark unapproved outreach as send-ready", () => {
    const draft = createOutreachDraft({
      recipient: {
        firstName: "Riya",
        companyName: "Acme",
        email: "riya@acme.example",
        contactStatus: "unverified",
        recipientCountryKnown: false,
        consent: false,
        suppressed: false,
      },
      senderName: "M",
      senderCompany: "Hytrax",
      offer: "We help revenue teams reduce manual research.",
      proofPoints: ["Public workflow signal"],
      callToAction: "Would a 15-minute review be useful?",
      campaignApproved: false,
      senderVerified: true,
      evidence: [],
    });

    expect(draft.status).toBe("blocked");
    expect(draft.policy.reasonCodes).toContain("campaign_not_approved");
  });

  it("turns an opt-out response into a suppression action", () => {
    const result = draftOutreachReply({
      recipientEmail: "riya@acme.example",
      recipientName: "Riya",
      recipientCompany: "Acme",
      replyText: "Please unsubscribe me and do not contact me again.",
      senderName: "M",
      senderCompany: "Hytrax",
      knowledgeBase: [],
    });

    expect(result.intent).toBe("unsubscribe");
    expect(result.recommendedAction).toBe("suppress");
    expect(result.suggestedReply).toBeNull();
  });
});
