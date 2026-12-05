-- 202_display_sound_setting.sql
-- The call sound (chime + voice) of TV screens is switched on or off from the
-- LiteHubs dashboard, not with a button on the TV itself.

BEGIN;

ALTER TABLE farm_displays
  ADD COLUMN IF NOT EXISTS sound_enabled boolean NOT NULL DEFAULT true;

ALTER TABLE appointment_site_settings
  ADD COLUMN IF NOT EXISTS queue_sound_enabled boolean NOT NULL DEFAULT true;

COMMIT;
