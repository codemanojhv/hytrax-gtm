-- Approval-first GTM control plane.
-- Secrets are never stored here; encrypted provider material lives in the
-- deployment secret manager and these rows keep only a reference.

CREATE TABLE IF NOT EXISTS connector_installations (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  connector_id text NOT NULL,
  provider_account_ref text,
  status text NOT NULL CHECK (status IN ('connected', 'needs_auth', 'disabled', 'error', 'planned')),
  capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  approval_mode text NOT NULL CHECK (approval_mode IN ('autonomous_safe', 'approval_required')),
  granted_scopes jsonb NOT NULL DEFAULT '[]'::jsonb,
  secret_ref text,
  last_health_at timestamptz,
  health_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, connector_id)
);

CREATE TABLE IF NOT EXISTS autonomy_policies (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('copilot', 'approval_required', 'autonomous_safe')),
  policy_version integer NOT NULL DEFAULT 1,
  rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS approval_requests (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id uuid REFERENCES graph_runs(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('campaign_launch', 'message_send', 'crm_write', 'social_action', 'connector_auth', 'policy_override')),
  title text NOT NULL,
  summary text NOT NULL,
  risk text NOT NULL CHECK (risk IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'cancelled')),
  requested_by text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  required_role text NOT NULL CHECK (required_role IN ('owner', 'admin', 'reviewer', 'sender')),
  connector_id text,
  action_preview text NOT NULL,
  evidence_count integer NOT NULL DEFAULT 0 CHECK (evidence_count >= 0),
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  decided_by text,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS run_events (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id uuid REFERENCES graph_runs(id) ON DELETE CASCADE,
  actor text NOT NULL CHECK (actor IN ('agent', 'human', 'connector', 'system')),
  kind text NOT NULL,
  title text NOT NULL,
  detail text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS connector_action_attempts (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id uuid REFERENCES graph_runs(id) ON DELETE SET NULL,
  approval_id uuid REFERENCES approval_requests(id) ON DELETE SET NULL,
  connector_id text NOT NULL,
  capability text NOT NULL,
  action_name text NOT NULL,
  idempotency_key text NOT NULL,
  status text NOT NULL CHECK (status IN ('planned', 'blocked', 'approved', 'executing', 'succeeded', 'failed', 'cancelled')),
  request_hash text NOT NULL,
  provider_request_ref text,
  error_code text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS connector_installations_workspace_idx
  ON connector_installations(workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS approval_requests_workspace_idx
  ON approval_requests(workspace_id, status, requested_at DESC);
CREATE INDEX IF NOT EXISTS run_events_workspace_idx
  ON run_events(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS connector_action_attempts_workspace_idx
  ON connector_action_attempts(workspace_id, created_at DESC);

ALTER TABLE connector_installations ENABLE ROW LEVEL SECURITY;
ALTER TABLE autonomy_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE run_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE connector_action_attempts ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'connector_installations', 'approval_requests', 'run_events',
    'connector_action_attempts'
  ] LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS workspace_isolation ON %I; CREATE POLICY workspace_isolation ON %I USING (workspace_id::text = current_setting(''app.workspace_id'', true)) WITH CHECK (workspace_id::text = current_setting(''app.workspace_id'', true));',
      table_name,
      table_name
    );
  END LOOP;

  DROP POLICY IF EXISTS workspace_isolation ON autonomy_policies;
  CREATE POLICY workspace_isolation ON autonomy_policies
    USING (workspace_id::text = current_setting('app.workspace_id', true))
    WITH CHECK (workspace_id::text = current_setting('app.workspace_id', true));
END $$;
