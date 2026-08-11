import { describe, expect, it } from "vitest";
import { intelligenceRequestSchema } from "../src/index.js";

describe("contracts", () => {
  it("accepts a public site URL", () => {
    expect(
      intelligenceRequestSchema.parse({ url: "https://example.com" }),
    ).toMatchObject({
      url: "https://example.com",
      maxPages: 1,
    });
  });

  it("rejects non-http URLs", () => {
    expect(() =>
      intelligenceRequestSchema.parse({ url: "file:///etc/passwd" }),
    ).toThrow();
  });
});
