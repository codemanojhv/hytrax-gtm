-- Remove prototype connector success states unless a workspace-owned
-- credential reference exists. A live health check still gates connected.
UPDATE connector_installations
SET status = 'needs_auth',
    health_message = 'No authenticated Agent Reach runner or research provider is configured.',
    updated_at = now()
WHERE connector_id = 'agent-reach'
  AND status = 'connected'
  AND secret_ref IS NULL;

UPDATE connector_installations
SET status = 'needs_auth',
    health_message = 'Microsoft OAuth adapter is ready to be installed per workspace.',
    updated_at = now()
WHERE connector_id = 'outlook'
  AND status = 'planned'
  AND secret_ref IS NULL;
