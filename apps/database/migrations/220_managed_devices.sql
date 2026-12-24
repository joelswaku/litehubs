-- Company phones and tablets managed through Google's Android Management API
-- (LiteHubs acts as the EMM). One Android Enterprise per organization, then
-- the devices enrolled into it with a QR code.

BEGIN;

CREATE TABLE device_enterprises (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  -- "enterprises/LC0123abcd" once the company finished Google's sign-up.
  enterprise_name text,
  -- "signupUrls/C..." while the sign-up is in progress.
  signup_url_name text,
  created_by_member_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id)
);
SELECT enable_tenant_rls('device_enterprises');

CREATE TABLE managed_devices (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  -- "enterprises/LC.../devices/3a..." from Google.
  device_name text NOT NULL,
  label text,
  employee_id uuid,
  policy_code text NOT NULL DEFAULT 'kiosk',
  state text,
  manufacturer text,
  model text,
  android_version text,
  serial_number text,
  battery_level integer,
  last_status_at timestamptz,
  enrolled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CONSTRAINT managed_devices_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT managed_devices_name_unique UNIQUE (organization_id, device_name),
  CONSTRAINT managed_devices_policy_check CHECK (policy_code IN ('kiosk', 'work')),
  CONSTRAINT managed_devices_employee_fk FOREIGN KEY (organization_id, employee_id)
    REFERENCES employees(organization_id, id) ON DELETE SET NULL (employee_id)
);
SELECT enable_tenant_rls('managed_devices');

INSERT INTO permissions (code, resource, action, module_code, description)
VALUES
  ('devices.read',   'devices', 'read',   'security', 'See the company phones and tablets'),
  ('devices.manage', 'devices', 'manage', 'security', 'Add, lock, restart and wipe company phones and tablets')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_preset_permissions (role_preset_code, permission_code)
SELECT rp.code, p.code FROM role_presets rp CROSS JOIN permissions p
 WHERE p.resource = 'devices' AND rp.code IN ('owner', 'general_manager')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (organization_id, role_id, permission_id)
SELECT r.organization_id, r.id, p.id FROM roles r JOIN permissions p ON p.resource = 'devices'
 WHERE r.code IN ('owner', 'general_manager')
ON CONFLICT DO NOTHING;

COMMIT;
