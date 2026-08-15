import { describe, expect, it } from "vitest";
import { createDefaultConnectorRegistry } from "../src/index.js";

describe("connector registry", () => {
  it("exposes pluggable provider registrations", () => {
    const registry = createDefaultConnectorRegistry();
    expect(registry.list().map((item) => item.id)).toEqual([
      "agent-reach",
      "exa",
      "apollo",
      "zerobounce",
      "gmail",
      "outlook",
      "hubspot",
      "slack",
      "calendar",
      "voice",
    ]);
  });

  it("keeps unconfigured connectors non-executable", async () => {
    const registry = createDefaultConnectorRegistry();
    const adapter = registry.create("gmail");
    const result = await adapter.execute(
      "send",
      { to: "person@example.com" },
      { workspaceId: "demo", actorId: "agent", idempotencyKey: "test-1" },
    );
    expect(result).toMatchObject({
      ok: false,
      errorCode: "connector_not_configured",
    });
  });
});
