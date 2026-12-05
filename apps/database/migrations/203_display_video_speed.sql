-- 203_display_video_speed.sql
-- Playback speed of the videos on a display screen (0.5× slow … 1.5× fast).

BEGIN;

ALTER TABLE farm_displays
  ADD COLUMN IF NOT EXISTS video_speed numeric(3,2) NOT NULL DEFAULT 1
  CHECK (video_speed BETWEEN 0.25 AND 2);

COMMIT;
