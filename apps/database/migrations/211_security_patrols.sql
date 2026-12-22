-- 211_security_patrols.sql
-- Guard tours ("rondes de sécurité"): fixed checkpoints carrying an NFC tag
-- and/or a QR code, routes that list them in order with a schedule, rounds a
-- guard walks, every scan with its time, method and position, and the problems
-- reported on the way. Additive only.

BEGIN;

-- ------------------------------------------------------------ checkpoints ----
CREATE TABLE IF NOT EXISTS patrol_checkpoints (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  name            text NOT NULL,
  -- Where exactly, in words: "Portail principal, pilier gauche".
  location_detail text,
  zone            text,
  -- Factory serial number of the NFC chip, read by the guard's phone. It cannot
  -- be copied into a link, so a scan that matches it is a verified presence.
  tag_uid         text,
  -- Secret code inside the link written to the tag and printed in the QR code.
  link_code       text NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', ''),
  latitude        double precision,
  longitude       double precision,
  -- A scan farther than this from the recorded position is flagged.
  radius_meters   integer NOT NULL DEFAULT 150,
  is_active       boolean NOT NULL DEFAULT true,
  sort_order      integer NOT NULL DEFAULT 0,
  created_by      uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CONSTRAINT patrol_checkpoints_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT patrol_checkpoints_link_code_unique UNIQUE (link_code),
  CONSTRAINT patrol_checkpoints_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT patrol_checkpoints_radius_range CHECK (radius_meters BETWEEN 10 AND 5000),
  CONSTRAINT patrol_checkpoints_position_pair CHECK ((latitude IS NULL) = (longitude IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS patrol_checkpoints_tag_unique
  ON patrol_checkpoints (organization_id, tag_uid) WHERE tag_uid IS NOT NULL;
DROP TRIGGER IF EXISTS patrol_checkpoints_set_updated_at ON patrol_checkpoints;
CREATE TRIGGER patrol_checkpoints_set_updated_at BEFORE UPDATE ON patrol_checkpoints
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
SELECT enable_tenant_rls('patrol_checkpoints');

-- ----------------------------------------------------------------- routes ----
CREATE TABLE IF NOT EXISTS patrol_routes (
  id               uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  name             text NOT NULL,
  description      text,
  -- Active window in local time; end before start means overnight (18:00-06:00).
  start_time       time NOT NULL DEFAULT '18:00',
  end_time         time NOT NULL DEFAULT '06:00',
  -- A round is expected every N minutes inside the window.
  interval_minutes integer NOT NULL DEFAULT 120,
  grace_minutes    integer NOT NULL DEFAULT 15,
  -- ISO weekdays (1 = Monday ... 7 = Sunday).
  days_of_week     smallint[] NOT NULL DEFAULT '{1,2,3,4,5,6,7}',
  timezone         text NOT NULL DEFAULT 'Africa/Kinshasa',
  -- Points must be scanned in the listed order.
  enforce_order    boolean NOT NULL DEFAULT false,
  is_active        boolean NOT NULL DEFAULT true,
  created_by       uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CONSTRAINT patrol_routes_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT patrol_routes_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT patrol_routes_interval_range CHECK (interval_minutes BETWEEN 10 AND 1440),
  CONSTRAINT patrol_routes_grace_range CHECK (grace_minutes BETWEEN 0 AND 240),
  CONSTRAINT patrol_routes_days_valid CHECK (days_of_week <@ '{1,2,3,4,5,6,7}'::smallint[])
);
DROP TRIGGER IF EXISTS patrol_routes_set_updated_at ON patrol_routes;
CREATE TRIGGER patrol_routes_set_updated_at BEFORE UPDATE ON patrol_routes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
SELECT enable_tenant_rls('patrol_routes');

CREATE TABLE IF NOT EXISTS patrol_route_checkpoints (
  organization_id uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  route_id        uuid NOT NULL,
  checkpoint_id   uuid NOT NULL,
  position        integer NOT NULL,
  PRIMARY KEY (route_id, checkpoint_id),
  CONSTRAINT patrol_route_checkpoints_route_fk FOREIGN KEY (organization_id, route_id)
    REFERENCES patrol_routes (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT patrol_route_checkpoints_checkpoint_fk FOREIGN KEY (organization_id, checkpoint_id)
    REFERENCES patrol_checkpoints (organization_id, id) ON DELETE CASCADE
);
SELECT enable_tenant_rls('patrol_route_checkpoints');

-- ----------------------------------------------------------------- rounds ----
CREATE TABLE IF NOT EXISTS patrol_rounds (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  route_id        uuid NOT NULL,
  guard_user_id   uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  started_at      timestamptz NOT NULL DEFAULT now(),
  finished_at     timestamptz,
  status          text NOT NULL DEFAULT 'in_progress',
  note            text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CONSTRAINT patrol_rounds_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT patrol_rounds_route_fk FOREIGN KEY (organization_id, route_id)
    REFERENCES patrol_routes (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT patrol_rounds_status_check CHECK (status IN ('in_progress', 'completed', 'incomplete')),
  CONSTRAINT patrol_rounds_finished CHECK (status = 'in_progress' OR finished_at IS NOT NULL)
);
-- One open round per guard at a time.
CREATE UNIQUE INDEX IF NOT EXISTS patrol_rounds_one_open
  ON patrol_rounds (organization_id, guard_user_id) WHERE status = 'in_progress';
CREATE INDEX IF NOT EXISTS patrol_rounds_route_idx ON patrol_rounds (organization_id, route_id, started_at DESC);
DROP TRIGGER IF EXISTS patrol_rounds_set_updated_at ON patrol_rounds;
CREATE TRIGGER patrol_rounds_set_updated_at BEFORE UPDATE ON patrol_rounds
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
SELECT enable_tenant_rls('patrol_rounds');

-- ------------------------------------------------------------------ scans ----
CREATE TABLE IF NOT EXISTS patrol_scans (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  checkpoint_id   uuid NOT NULL,
  round_id        uuid,
  guard_user_id   uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  scanned_at      timestamptz NOT NULL DEFAULT now(),
  -- nfc = chip read in LiteHubs (serial checked); link = tag link opened by
  -- the phone; qr = printed code; manual = entered by a supervisor.
  method          text NOT NULL,
  verified        boolean NOT NULL DEFAULT false,
  tag_uid         text,
  latitude        double precision,
  longitude       double precision,
  accuracy_meters double precision,
  distance_meters double precision,
  out_of_range    boolean NOT NULL DEFAULT false,
  out_of_order    boolean NOT NULL DEFAULT false,
  note            text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CONSTRAINT patrol_scans_checkpoint_fk FOREIGN KEY (organization_id, checkpoint_id)
    REFERENCES patrol_checkpoints (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT patrol_scans_round_fk FOREIGN KEY (organization_id, round_id)
    REFERENCES patrol_rounds (organization_id, id) ON DELETE SET NULL (round_id),
  CONSTRAINT patrol_scans_method_check CHECK (method IN ('nfc', 'link', 'qr', 'manual'))
);
CREATE INDEX IF NOT EXISTS patrol_scans_time_idx ON patrol_scans (organization_id, scanned_at DESC);
CREATE INDEX IF NOT EXISTS patrol_scans_checkpoint_idx ON patrol_scans (organization_id, checkpoint_id, scanned_at DESC);
CREATE INDEX IF NOT EXISTS patrol_scans_round_idx ON patrol_scans (round_id);
SELECT enable_tenant_rls('patrol_scans');

-- ---------------------------------------------------------- observations ----
-- What the guard saw at a point ("portail ouvert", "lampe cassée"). Serious
-- ones can be turned into a formal incident from the Incidents register.
CREATE TABLE IF NOT EXISTS patrol_reports (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  checkpoint_id   uuid,
  round_id        uuid,
  guard_user_id   uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  severity        text NOT NULL DEFAULT 'info',
  description     text NOT NULL,
  latitude        double precision,
  longitude       double precision,
  status          text NOT NULL DEFAULT 'open',
  resolved_at     timestamptz,
  resolved_by     uuid REFERENCES users (id) ON DELETE SET NULL,
  resolution_note text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CONSTRAINT patrol_reports_checkpoint_fk FOREIGN KEY (organization_id, checkpoint_id)
    REFERENCES patrol_checkpoints (organization_id, id) ON DELETE SET NULL (checkpoint_id),
  CONSTRAINT patrol_reports_round_fk FOREIGN KEY (organization_id, round_id)
    REFERENCES patrol_rounds (organization_id, id) ON DELETE SET NULL (round_id),
  CONSTRAINT patrol_reports_severity_check CHECK (severity IN ('info', 'warning', 'urgent')),
  CONSTRAINT patrol_reports_status_check CHECK (status IN ('open', 'resolved')),
  CONSTRAINT patrol_reports_description_not_blank CHECK (btrim(description) <> ''),
  CONSTRAINT patrol_reports_resolved CHECK (status = 'open' OR resolved_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS patrol_reports_open_idx ON patrol_reports (organization_id, created_at DESC) WHERE status = 'open';
DROP TRIGGER IF EXISTS patrol_reports_set_updated_at ON patrol_reports;
CREATE TRIGGER patrol_reports_set_updated_at BEFORE UPDATE ON patrol_reports
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
SELECT enable_tenant_rls('patrol_reports');

-- ------------------------------------------------------------ permissions ----
INSERT INTO permissions (code, resource, action, module_code, description)
VALUES
  ('patrols.read',   'patrols', 'read',   'security', 'See the patrol dashboard, rounds, scans and reports'),
  ('patrols.manage', 'patrols', 'manage', 'security', 'Set up checkpoints, tags and patrol routes; resolve reports'),
  ('patrols.scan',   'patrols', 'scan',   'security', 'Walk patrol rounds: scan checkpoints and report problems')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_presets
  (code, name, description, level, industry_code, is_owner_role, sort_order, data_scope)
VALUES
  ('security_guard', 'Security guard',
   'Walks patrol rounds: scans the NFC tags or QR codes at each checkpoint and reports problems.',
   80, NULL, false, 108, 'organization')
ON CONFLICT (code) DO UPDATE
  SET name = EXCLUDED.name, description = EXCLUDED.description, level = EXCLUDED.level,
      industry_code = EXCLUDED.industry_code, is_owner_role = EXCLUDED.is_owner_role,
      sort_order = EXCLUDED.sort_order, data_scope = EXCLUDED.data_scope;

-- Managers get everything; guards only scan.
INSERT INTO role_preset_permissions (role_preset_code, permission_code)
SELECT rp.code, p.code FROM role_presets rp CROSS JOIN permissions p
 WHERE p.resource = 'patrols'
   AND (rp.code IN ('owner', 'general_manager', 'farm_operations_manager', 'farm_manager', 'security_officer')
        OR (rp.code = 'security_guard' AND p.code = 'patrols.scan'))
ON CONFLICT DO NOTHING;

INSERT INTO roles (organization_id, code, name, description, level, data_scope, is_system)
SELECT o.id, rp.code, rp.name, rp.description, rp.level, rp.data_scope, true
  FROM organizations o JOIN role_presets rp ON rp.code = 'security_guard'
ON CONFLICT (organization_id, code) DO UPDATE
  SET name = EXCLUDED.name, description = EXCLUDED.description, level = EXCLUDED.level,
      data_scope = EXCLUDED.data_scope, is_system = true;

INSERT INTO role_permissions (organization_id, role_id, permission_id)
SELECT r.organization_id, r.id, p.id FROM roles r JOIN permissions p ON p.resource = 'patrols'
 WHERE r.code IN ('owner', 'general_manager', 'farm_operations_manager', 'farm_manager', 'security_officer')
    OR (r.code = 'security_guard' AND p.code = 'patrols.scan')
ON CONFLICT DO NOTHING;

COMMIT;
