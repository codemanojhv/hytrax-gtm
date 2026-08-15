import { describe, expect, it } from "vitest";
import { resolveTenant, resolveWebhookTenant } from "../src/auth.js";

describe("tenant authentication", () => {
  it("uses an explicit local identity only in development", async () => {
    await expect(
      resolveTenant(new Request("http://localhost/v1/dashboard"), {
        ENVIRONMENT: "development",
        DEV_WORKSPACE_ID: "workspace-local",
        DEV_WORKSPACE_NAME: "Local workspace",
        DEV_USER_ID: "developer-local",
      }),
    ).resolves.toMatchObject({
      userId: "developer-local",
      workspaceId: "workspace-local",
      workspaceName: "Local workspace",
      role: "owner",
      environment: "development",
    });
  });

  it("requires a bearer token outside development", async () => {
    await expect(
      resolveTenant(new Request("https://api.example/v1/dashboard"), {
        ENVIRONMENT: "production",
      }),
    ).rejects.toMatchObject({
      status: 401,
      code: "authentication_required",
    });
  });

  it("allows the unsigned local webhook shortcut only in development", async () => {
    await expect(
      resolveWebhookTenant(
        new Request("http://localhost/v1/webhooks/email/reply"),
        "{}",
        { ENVIRONMENT: "development", DEV_WORKSPACE_ID: "workspace-local" },
      ),
    ).resolves.toMatchObject({
      workspaceId: "workspace-local",
      userId: "provider:webhook",
    });
  });
});
