-- 213_app_web_handoff.sql
-- The LiteHubs phone app opens web pages (tasks, leave, payslips…) in a
-- built-in browser. It hands its sign-in over with a one-time code valid 60
-- seconds; the browser gets its own session so the two never share a refresh
-- token. Platform-plane table, like refresh_tokens.
BEGIN;
CREATE TABLE IF NOT EXISTS auth_handoff_codes (
  code_hash       text PRIMARY KEY,
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  organization_id uuid REFERENCES organizations (id) ON DELETE CASCADE,
  expires_at      timestamptz NOT NULL,
  used_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_handoff_codes_expiry_idx ON auth_handoff_codes (expires_at);
COMMIT;
