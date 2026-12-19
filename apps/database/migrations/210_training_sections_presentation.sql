-- 210_training_sections_presentation.sql
-- Lessons are organised in sections (a "section" block opens a new one, with
-- its own layout, background and navigation) and each lesson can choose how
-- sections are presented: continuous, sequential or hybrid. Additive only.

BEGIN;

ALTER TABLE training_content_blocks DROP CONSTRAINT IF EXISTS training_content_blocks_type_check;
ALTER TABLE training_content_blocks ADD CONSTRAINT training_content_blocks_type_check CHECK (block_type IN (
  'heading','text','image','document','video','audio','file','link','callout','checklist','procedure',
  'acknowledgment','reflection','single_question','quiz','supervisor_verification',
  'banner','quote','gallery','divider',
  'accordion','tabs','flashcards','hotspot','diagram',
  'matching','sorting','scenario',
  'continue','section'
));

-- NULL = the company default (training_branding.reveal_mode).
ALTER TABLE training_lessons ADD COLUMN IF NOT EXISTS presentation_mode text;
DO $$ BEGIN
  ALTER TABLE training_lessons ADD CONSTRAINT training_lessons_presentation_mode_check
    CHECK (presentation_mode IS NULL OR presentation_mode IN ('continuous','sequential','hybrid'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Company default: the three presentation modes (hybrid recommended).
ALTER TABLE training_branding DROP CONSTRAINT IF EXISTS training_branding_reveal_mode_check;
-- Per organization, so the update also passes the tenant policy.
DO $$
DECLARE org record;
BEGIN
  FOR org IN SELECT id FROM organizations LOOP
    PERFORM set_config('app.organization_id', org.id::text, true);
    UPDATE training_branding
       SET reveal_mode = CASE reveal_mode WHEN 'scroll' THEN 'continuous' WHEN 'continue' THEN 'hybrid' ELSE reveal_mode END
     WHERE organization_id = org.id;
  END LOOP;
  PERFORM set_config('app.organization_id', '', true);
END $$;
ALTER TABLE training_branding ALTER COLUMN reveal_mode SET DEFAULT 'hybrid';
ALTER TABLE training_branding ADD CONSTRAINT training_branding_reveal_mode_check
  CHECK (reveal_mode IN ('continuous','sequential','hybrid'));

COMMIT;
