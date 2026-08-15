PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'researcher', 'reviewer', 'sender', 'viewer')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE IF NOT EXISTS connector_credentials (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  connector_id TEXT NOT NULL,
  provider_account_ref TEXT,
  secret_ref TEXT NOT NULL,
  scopes_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, connector_id)
);

CREATE TABLE IF NOT EXISTS campaign_snapshots (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES gtm_runs(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  snapshot_hash TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  model_version TEXT NOT NULL,
  sender_connector_id TEXT,
  definition_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (workspace_id, run_id, version),
  UNIQUE (workspace_id, snapshot_hash)
);

CREATE TABLE IF NOT EXISTS campaign_messages (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES gtm_runs(id) ON DELETE CASCADE,
  snapshot_id TEXT REFERENCES campaign_snapshots(id) ON DELETE SET NULL,
  prospect_id TEXT REFERENCES prospects(id) ON DELETE SET NULL,
  step INTEGER NOT NULL CHECK (step BETWEEN 0 AND 5),
  recipient_email TEXT NOT NULL,
  recipient_name TEXT,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL CHECK (status IN ('draft', 'approved', 'scheduled', 'queued', 'sent', 'delivered', 'replied', 'bounced', 'failed', 'cancelled', 'suppressed')),
  scheduled_at TEXT,
  provider_message_id TEXT,
  provider_thread_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  signature_valid INTEGER NOT NULL DEFAULT 0,
  payload_hash TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  received_at TEXT NOT NULL,
  processed_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('received', 'processed', 'ignored', 'failed')),
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS growth_reports (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  cadence TEXT NOT NULL CHECK (cadence IN ('daily', 'weekly', 'monthly')),
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (workspace_id, cadence, period_start, period_end)
);

CREATE TABLE IF NOT EXISTS usage_ledger (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES gtm_runs(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  capability TEXT NOT NULL,
  units REAL NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runner_devices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  public_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pairing', 'online', 'offline', 'revoked')),
  last_seen_at TEXT,
  capabilities_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

ALTER TABLE approval_requests ADD COLUMN snapshot_hash TEXT;
ALTER TABLE approval_requests ADD COLUMN decided_by TEXT;
ALTER TABLE gtm_runs ADD COLUMN regions_json TEXT NOT NULL DEFAULT '["US","IN"]';
ALTER TABLE gtm_runs ADD COLUMN target_count INTEGER NOT NULL DEFAULT 50;
ALTER TABLE gtm_runs ADD COLUMN channels_json TEXT NOT NULL DEFAULT '["email"]';

CREATE INDEX IF NOT EXISTS workspace_members_user_idx ON workspace_members(user_id, workspace_id);
CREATE INDEX IF NOT EXISTS campaign_messages_run_idx ON campaign_messages(run_id, step, updated_at DESC);
CREATE INDEX IF NOT EXISTS webhook_events_workspace_idx ON webhook_events(workspace_id, received_at DESC);
CREATE INDEX IF NOT EXISTS growth_reports_workspace_idx ON growth_reports(workspace_id, cadence, period_start DESC);
CREATE INDEX IF NOT EXISTS usage_ledger_workspace_idx ON usage_ledger(workspace_id, created_at DESC);
