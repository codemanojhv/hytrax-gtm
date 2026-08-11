import { describe, expect, it } from "vitest";
import { evaluateOutboundPolicy } from "../src/index.js";

const base = {
  channel: "email" as const,
  contactStatus: "verified" as const,
  campaignApproved: true,
  recipientCountryKnown: true,
  senderVerified: true,
  suppressed: false,
};

describe("outbound policy", () => {
  it("permits an approved verified email", () => {
    expect(evaluateOutboundPolicy(base).result).toBe("permit");
  });

  it("denies suppressed recipients", () => {
    expect(evaluateOutboundPolicy({ ...base, suppressed: true }).result).toBe(
      "deny",
    );
  });

  it("requires consent for a voice call", () => {
    expect(evaluateOutboundPolicy({ ...base, channel: "voice" }).result).toBe(
      "review",
    );
  });
});
