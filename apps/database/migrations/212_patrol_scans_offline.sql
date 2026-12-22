-- 212_patrol_scans_offline.sql
-- The LiteHubs phone app keeps scans made without network and sends them
-- later: each carries an id made on the phone so a resent scan counts once.
BEGIN;
ALTER TABLE patrol_scans ADD COLUMN IF NOT EXISTS client_id text;
CREATE UNIQUE INDEX IF NOT EXISTS patrol_scans_client_unique
  ON patrol_scans (organization_id, guard_user_id, client_id) WHERE client_id IS NOT NULL;
COMMIT;
