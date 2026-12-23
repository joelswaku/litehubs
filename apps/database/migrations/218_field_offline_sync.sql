-- Phones on the farm keep entries without network and send them later. A
-- retry after a lost answer must not add the record twice: every pig and
-- agriculture field record sent from the app now carries a client key.

ALTER TABLE pig_offline_sync_operations
  DROP CONSTRAINT pig_offline_sync_operations_resource_check;
ALTER TABLE pig_offline_sync_operations
  ADD CONSTRAINT pig_offline_sync_operations_resource_check CHECK (resource IN (
    'daily-records', 'mortality', 'feed', 'water', 'weights', 'health',
    'vaccinations', 'treatments', 'losses'
  ));

CREATE TABLE agriculture_offline_sync_operations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  resource text NOT NULL,
  client_sync_key uuid NOT NULL,
  record_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CONSTRAINT agriculture_offline_sync_operations_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT agriculture_offline_sync_operations_key_unique UNIQUE (organization_id, resource, client_sync_key),
  CONSTRAINT agriculture_offline_sync_operations_resource_check CHECK (resource IN (
    'operations', 'irrigation', 'fertilizer', 'pesticides', 'scouting',
    'weather', 'harvest', 'losses'
  ))
);

SELECT enable_tenant_rls('agriculture_offline_sync_operations');

COMMENT ON TABLE agriculture_offline_sync_operations IS
  'Idempotency ledger for agriculture field records queued on a phone without network.';
