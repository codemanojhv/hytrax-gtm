import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

export type WorkspaceRole =
  "owner" | "admin" | "researcher" | "reviewer" | "sender" | "viewer";

export type TenantContext = {
  userId: string;
  workspaceId: string;
  workspaceName: string;
  role: WorkspaceRole;
  environment: "development" | "staging" | "production";
};

export type AuthEnv = {
  DB?: D1Database;
  ENVIRONMENT?: string;
  EMAIL_WEBHOOK_SECRET?: string;
  SUPABASE_JWKS_URL?: string;
  SUPABASE_JWT_SECRET?: string;
  SUPABASE_ISSUER?: string;
  SUPABASE_AUDIENCE?: string;
  DEV_WORKSPACE_ID?: string;
  DEV_WORKSPACE_NAME?: string;
  DEV_USER_ID?: string;
};

export class AuthError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 503,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function environmentOf(
  value: string | undefined,
): TenantContext["environment"] {
  if (value === "production") return "production";
  if (value === "staging") return "staging";
  return "development";
}

function tokenFrom(request: Request): string | null {
  const value = request.headers.get("authorization") ?? "";
  return value.startsWith("Bearer ") ? value.slice(7).trim() : null;
}

async function verifySupabaseToken(
  token: string,
  env: AuthEnv,
): Promise<JWTPayload> {
  const issuer = env.SUPABASE_ISSUER || undefined;
  const audience = env.SUPABASE_AUDIENCE || undefined;
  if (env.SUPABASE_JWKS_URL) {
    let jwks = jwksCache.get(env.SUPABASE_JWKS_URL);
    if (!jwks) {
      jwks = createRemoteJWKSet(new URL(env.SUPABASE_JWKS_URL));
      jwksCache.set(env.SUPABASE_JWKS_URL, jwks);
    }
    return (
      await jwtVerify(token, jwks, {
        issuer,
        audience,
      })
    ).payload;
  }
  if (env.SUPABASE_JWT_SECRET) {
    return (
      await jwtVerify(
        token,
        new TextEncoder().encode(env.SUPABASE_JWT_SECRET),
        {
          algorithms: ["HS256"],
          issuer,
          audience,
        },
      )
    ).payload;
  }
  throw new AuthError(
    503,
    "auth_configuration_missing",
    "Supabase token verification is not configured for this environment.",
  );
}

async function resolveMembership(
  userId: string,
  requestedWorkspaceId: string | null,
  env: AuthEnv,
): Promise<TenantContext> {
  if (!env.DB) {
    throw new AuthError(
      503,
      "membership_store_missing",
      "Workspace membership storage is not configured.",
    );
  }
  const row = requestedWorkspaceId
    ? await env.DB.prepare(
        "SELECT m.workspace_id, m.role, w.name FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = ? AND m.workspace_id = ?",
      )
        .bind(userId, requestedWorkspaceId)
        .first<Record<string, unknown>>()
    : await env.DB.prepare(
        "SELECT m.workspace_id, m.role, w.name FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END LIMIT 1",
      )
        .bind(userId)
        .first<Record<string, unknown>>();
  if (!row) {
    throw new AuthError(
      403,
      "workspace_membership_required",
      "The authenticated user is not a member of the requested workspace.",
    );
  }
  return {
    userId,
    workspaceId: String(row.workspace_id),
    workspaceName: String(row.name),
    role: String(row.role) as WorkspaceRole,
    environment: environmentOf(env.ENVIRONMENT),
  };
}

export async function resolveTenant(
  request: Request,
  env: AuthEnv,
): Promise<TenantContext> {
  const environment = environmentOf(env.ENVIRONMENT);
  const token = tokenFrom(request);
  if (!token && environment === "development") {
    return {
      userId: env.DEV_USER_ID || "local-operator",
      workspaceId: env.DEV_WORKSPACE_ID || "demo-workspace",
      workspaceName: env.DEV_WORKSPACE_NAME || "Hytrax GTM / Rehai",
      role: "owner",
      environment,
    };
  }
  if (!token) {
    throw new AuthError(
      401,
      "authentication_required",
      "Sign in before accessing a workspace.",
    );
  }
  let payload: JWTPayload;
  try {
    payload = await verifySupabaseToken(token, env);
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError(
      401,
      "invalid_authentication",
      "The access token is invalid or expired.",
    );
  }
  const userId = typeof payload.sub === "string" ? payload.sub : null;
  if (!userId) {
    throw new AuthError(
      401,
      "subject_missing",
      "The access token has no user subject.",
    );
  }
  const requestedWorkspaceId =
    environment === "development"
      ? request.headers.get("x-hytrax-workspace")
      : null;
  return resolveMembership(userId, requestedWorkspaceId, env);
}

async function hmacSha256(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  );
  return Array.from(new Uint8Array(signature))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function resolveWebhookTenant(
  request: Request,
  rawBody: string,
  env: AuthEnv,
): Promise<TenantContext> {
  const environment = environmentOf(env.ENVIRONMENT);
  const workspaceId =
    request.headers.get("x-hytrax-workspace")?.trim() ||
    (environment === "development"
      ? env.DEV_WORKSPACE_ID || "demo-workspace"
      : null);
  if (!workspaceId) {
    throw new AuthError(
      400,
      "webhook_workspace_required",
      "The webhook must identify its Hytrax workspace.",
    );
  }

  const signature = request.headers
    .get("x-hytrax-signature")
    ?.trim()
    .replace(/^sha256=/i, "");
  if (
    environment === "development" &&
    !env.EMAIL_WEBHOOK_SECRET &&
    !signature
  ) {
    return {
      userId: "provider:webhook",
      workspaceId,
      workspaceName: env.DEV_WORKSPACE_NAME || "Hytrax GTM / Rehai",
      role: "admin",
      environment,
    };
  }
  if (!env.EMAIL_WEBHOOK_SECRET) {
    throw new AuthError(
      503,
      "webhook_configuration_missing",
      "Inbound webhook verification is not configured for this environment.",
    );
  }
  if (!signature) {
    throw new AuthError(
      401,
      "webhook_signature_required",
      "The inbound webhook signature is required.",
    );
  }
  const expected = await hmacSha256(
    env.EMAIL_WEBHOOK_SECRET,
    `${workspaceId}.${rawBody}`,
  );
  if (!constantTimeEqual(signature.toLowerCase(), expected)) {
    throw new AuthError(
      401,
      "webhook_signature_invalid",
      "The inbound webhook signature is invalid.",
    );
  }

  if (!env.DB) {
    throw new AuthError(
      503,
      "membership_store_missing",
      "Workspace membership storage is not configured.",
    );
  }
  const row = await env.DB.prepare(
    "SELECT id, name FROM workspaces WHERE id = ?",
  )
    .bind(workspaceId)
    .first<Record<string, unknown>>();
  if (!row) {
    throw new AuthError(
      403,
      "workspace_not_found",
      "The webhook workspace does not exist.",
    );
  }
  return {
    userId: "provider:webhook",
    workspaceId,
    workspaceName: String(row.name),
    role: "admin",
    environment,
  };
}
