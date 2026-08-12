PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  autonomy_mode TEXT NOT NULL CHECK (autonomy_mode IN ('copilot', 'approval_required', 'autonomous_safe')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gtm_runs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  workflow_instance_id TEXT,
  name TEXT NOT NULL,
  goal TEXT NOT NULL,
  target_url TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled')),
  stage TEXT NOT NULL CHECK (stage IN ('understand', 'research', 'draft', 'approval', 'execute', 'done')),
  progress INTEGER NOT NULL CHECK (progress BETWEEN 0 AND 100),
  approval_id TEXT,
  audience_summary TEXT,
  selected_account_count INTEGER NOT NULL DEFAULT 0,
  selected_contact_count INTEGER NOT NULL DEFAULT 0,
  last_blocker TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approval_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES gtm_runs(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('campaign_launch', 'message_send', 'crm_write', 'social_action', 'connector_auth', 'policy_override')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  risk TEXT NOT NULL CHECK (risk IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'cancelled')),
  requested_by TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  required_role TEXT NOT NULL CHECK (required_role IN ('owner', 'admin', 'reviewer', 'sender')),
  connector_id TEXT,
  action_preview TEXT NOT NULL,
  evidence_count INTEGER NOT NULL DEFAULT 0,
  packet_json TEXT,
  decision_note TEXT,
  decided_at TEXT
);

CREATE TABLE IF NOT EXISTS connector_installations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  connector_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('connected', 'needs_auth', 'disabled', 'error', 'planned')),
  last_sync_at TEXT,
  health_message TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, connector_id)
);

CREATE TABLE IF NOT EXISTS prospects (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES gtm_runs(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL,
  company_url TEXT NOT NULL,
  fit_score INTEGER NOT NULL CHECK (fit_score BETWEEN 0 AND 100),
  fit_reasons_json TEXT NOT NULL,
  contact_points_json TEXT NOT NULL,
  evidence_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES gtm_runs(id) ON DELETE CASCADE,
  prospect_id TEXT REFERENCES prospects(id) ON DELETE SET NULL,
  connector_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'approved', 'blocked', 'sent', 'received', 'failed', 'suppressed')),
  provider_message_id TEXT,
  thread_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS suppressions (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  contact_value TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, contact_value)
);

CREATE TABLE IF NOT EXISTS run_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES gtm_runs(id) ON DELETE CASCADE,
  actor TEXT NOT NULL CHECK (actor IN ('agent', 'human', 'connector', 'system')),
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('info', 'success', 'warning', 'blocked')),
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS gtm_runs_workspace_idx ON gtm_runs(workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS approvals_workspace_idx ON approval_requests(workspace_id, status, requested_at DESC);
CREATE INDEX IF NOT EXISTS prospects_run_idx ON prospects(run_id, fit_score DESC);
CREATE INDEX IF NOT EXISTS messages_run_idx ON messages(run_id, created_at DESC);
CREATE INDEX IF NOT EXISTS run_events_workspace_idx ON run_events(workspace_id, created_at DESC);

