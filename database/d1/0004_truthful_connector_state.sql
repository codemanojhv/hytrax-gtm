-- Do not preserve the prototype's seeded Agent Reach success state.
-- A connector may become connected only after a live health check and a
-- workspace-owned credential/runner record exists.
UPDATE connector_installations
SET status = 'needs_auth',
    health_message = 'No Reach Runner is paired. Public research is available only through a configured provider; session-bound work stays local.',
    updated_at = datetime('now')
WHERE connector_id = 'agent-reach'
  AND status = 'connected'
  AND NOT EXISTS (
    SELECT 1
    FROM connector_credentials
    WHERE connector_credentials.workspace_id = connector_installations.workspace_id
      AND connector_credentials.connector_id = 'agent-reach'
  );

UPDATE connector_installations
SET status = 'needs_auth',
    health_message = 'Microsoft OAuth adapter is ready to be installed per workspace.',
    updated_at = datetime('now')
WHERE connector_id = 'outlook'
  AND status = 'planned'
  AND NOT EXISTS (
    SELECT 1
    FROM connector_credentials
    WHERE connector_credentials.workspace_id = connector_installations.workspace_id
      AND connector_credentials.connector_id = 'outlook'
  );
