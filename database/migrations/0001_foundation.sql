-- Hytrax GTM foundation schema.
-- Apply with a reviewed migration runner against PostgreSQL 17+.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS workspaces (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  legal_country text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'researcher', 'reviewer', 'sender', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE IF NOT EXISTS source_documents (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_url text,
  object_key text,
  source_type text NOT NULL CHECK (source_type IN ('website', 'document', 'search', 'social', 'provider', 'user')),
  content_hash text NOT NULL,
  excerpt text,
  captured_at timestamptz NOT NULL,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evidence_claims (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_document_id uuid NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  subject_type text NOT NULL,
  subject_id uuid,
  claim_key text NOT NULL,
  claim_value jsonb NOT NULL,
  confidence numeric(4,3) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  asserted_by text NOT NULL CHECK (asserted_by IN ('extractor', 'provider', 'user')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS companies (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  domain text NOT NULL,
  name text,
  profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  profile_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, domain)
);

CREATE TABLE IF NOT EXISTS icp_versions (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  version integer NOT NULL,
  definition jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'approved', 'superseded')),
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, version)
);

CREATE TABLE IF NOT EXISTS prospects (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  company_id uuid REFERENCES companies(id) ON DELETE SET NULL,
  full_name text,
  job_title text,
  country text,
  score numeric(5,2),
  score_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'researched',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contact_points (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  prospect_id uuid NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('business_email', 'business_phone', 'social')),
  value text NOT NULL,
  normalized_value text NOT NULL,
  status text NOT NULL CHECK (status IN ('verified', 'accept_all', 'unverified', 'invalid', 'suppressed', 'consent_required')),
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, kind, normalized_value)
);

CREATE TABLE IF NOT EXISTS suppressions (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  normalized_value text NOT NULL,
  reason text NOT NULL,
  source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, normalized_value)
);

CREATE TABLE IF NOT EXISTS campaigns (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'approved', 'paused', 'completed', 'cancelled')),
  definition jsonb NOT NULL,
  snapshot_hash text,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS graph_runs (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  graph_name text NOT NULL,
  graph_version text NOT NULL,
  status text NOT NULL CHECK (status IN ('queued', 'running', 'waiting', 'completed', 'failed', 'cancelled')),
  state_ref text,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_document_id uuid NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL,
  content text NOT NULL,
  embedding vector,
  embedding_model text NOT NULL,
  embedding_dimension integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_document_id, chunk_index, embedding_model)
);

CREATE INDEX IF NOT EXISTS source_documents_workspace_idx ON source_documents(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS evidence_claims_workspace_idx ON evidence_claims(workspace_id, claim_key);
CREATE INDEX IF NOT EXISTS prospects_workspace_idx ON prospects(workspace_id, score DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS campaigns_workspace_idx ON campaigns(workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS graph_runs_workspace_idx ON graph_runs(workspace_id, updated_at DESC);

ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE source_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE icp_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE prospects ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppressions ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE graph_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_chunks ENABLE ROW LEVEL SECURITY;

-- The application role must set app.workspace_id in every transaction.
-- Policies are intentionally explicit and deny access when the setting is absent.
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'workspace_members', 'source_documents', 'evidence_claims', 'companies',
    'icp_versions', 'prospects', 'contact_points', 'suppressions',
    'campaigns', 'graph_runs', 'knowledge_chunks'
  ] LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS workspace_isolation ON %I; CREATE POLICY workspace_isolation ON %I USING (workspace_id::text = current_setting(''app.workspace_id'', true)) WITH CHECK (workspace_id::text = current_setting(''app.workspace_id'', true));',
      table_name,
      table_name
    );
  END LOOP;
END $$;
