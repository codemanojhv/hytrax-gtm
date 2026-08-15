-- Production operating plane for multi-tenant missions, exact approvals,
-- inbound idempotency, usage, and growth reporting.

ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS snapshot_hash text;
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS decided_by text;
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS decided_at timestamptz;

CREATE TABLE IF NOT EXISTS campaign_snapshots (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES graph_runs(id) ON DELETE CASCADE,
  version integer NOT NULL,
  snapshot_hash text NOT NULL,
  policy_version text NOT NULL,
  model_version text NOT NULL,
  sender_connector_id text,
  definition jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, run_id, version),
  UNIQUE (workspace_id, snapshot_hash)
);

CREATE TABLE IF NOT EXISTS campaign_messages (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES graph_runs(id) ON DELETE CASCADE,
  snapshot_id uuid REFERENCES campaign_snapshots(id) ON DELETE SET NULL,
  prospect_id uuid REFERENCES prospects(id) ON DELETE SET NULL,
  step integer NOT NULL CHECK (step BETWEEN 0 AND 5),
  recipient_email text NOT NULL,
  recipient_name text,
  subject text NOT NULL,
  body text NOT NULL,
  evidence_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL CHECK (status IN ('draft', 'approved', 'scheduled', 'queued', 'sent', 'delivered', 'replied', 'bounced', 'failed', 'cancelled', 'suppressed')),
  scheduled_at timestamptz,
  provider_message_id text,
  provider_thread_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id uuid PRIMARY KEY,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  signature_valid boolean NOT NULL DEFAULT false,
  payload_hash text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  status text NOT NULL CHECK (status IN ('received', 'processed', 'ignored', 'failed')),
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS growth_reports (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  cadence text NOT NULL CHECK (cadence IN ('daily', 'weekly', 'monthly')),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, cadence, period_start, period_end)
);

CREATE TABLE IF NOT EXISTS usage_ledger (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id uuid REFERENCES graph_runs(id) ON DELETE SET NULL,
  provider text NOT NULL,
  capability text NOT NULL,
  units numeric NOT NULL DEFAULT 0,
  estimated_cost_usd numeric NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS runner_devices (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  public_key text NOT NULL,
  status text NOT NULL CHECK (status IN ('pairing', 'online', 'offline', 'revoked')),
  last_seen_at timestamptz,
  capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS campaign_messages_workspace_idx ON campaign_messages(workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS campaign_messages_run_idx ON campaign_messages(run_id, step, updated_at DESC);
CREATE INDEX IF NOT EXISTS webhook_events_workspace_idx ON webhook_events(workspace_id, received_at DESC);
CREATE INDEX IF NOT EXISTS growth_reports_workspace_idx ON growth_reports(workspace_id, cadence, period_start DESC);
CREATE INDEX IF NOT EXISTS usage_ledger_workspace_idx ON usage_ledger(workspace_id, created_at DESC);

ALTER TABLE campaign_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE growth_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE runner_devices ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'campaign_snapshots', 'campaign_messages', 'webhook_events',
    'growth_reports', 'usage_ledger', 'runner_devices'
  ] LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS workspace_isolation ON %I; CREATE POLICY workspace_isolation ON %I USING (workspace_id::text = current_setting(''app.workspace_id'', true)) WITH CHECK (workspace_id::text = current_setting(''app.workspace_id'', true));',
      table_name,
      table_name
    );
  END LOOP;
END $$;
