-- 209_training_rich_components.sql
-- Professional learning components (Rise / Captivate style) and per-company
-- training branding. Additive only: existing courses, blocks and learner
-- progress are kept untouched.

BEGIN;

-- 1. New content components for the course builder and learner player.
ALTER TABLE training_content_blocks DROP CONSTRAINT IF EXISTS training_content_blocks_type_check;
ALTER TABLE training_content_blocks ADD CONSTRAINT training_content_blocks_type_check CHECK (block_type IN (
  'heading','text','image','document','video','audio','file','link','callout','checklist','procedure',
  'acknowledgment','reflection','single_question','quiz','supervisor_verification',
  -- presentation
  'banner','quote','gallery','divider',
  -- explore
  'accordion','tabs','flashcards','hotspot','diagram',
  -- practice (graded by the server)
  'matching','sorting','scenario',
  -- pacing: the learner presses "Continue" to reveal what follows
  'continue'
));

-- 2. Optional cover image of a course, shown in the learner sidebar.
ALTER TABLE training_courses ADD COLUMN IF NOT EXISTS cover_document_id uuid;
DO $$ BEGIN
  ALTER TABLE training_courses ADD CONSTRAINT training_courses_cover_fk
    FOREIGN KEY (organization_id, cover_document_id) REFERENCES documents (organization_id, id) ON DELETE SET NULL (cover_document_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Training look and feel of each company (LiteHubs engine, company identity).
CREATE TABLE IF NOT EXISTS training_branding (
  organization_id   uuid PRIMARY KEY REFERENCES organizations (id) ON DELETE CASCADE,
  primary_color     text NOT NULL DEFAULT '#24488f' CHECK (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  accent_color      text NOT NULL DEFAULT '#6643ae' CHECK (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  logo_document_id  uuid,
  cover_document_id uuid,
  -- Pedagogical defaults: reveal content step by step with "Continue" bars.
  reveal_mode       text NOT NULL DEFAULT 'continue' CHECK (reveal_mode IN ('continue','scroll')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT training_branding_logo_fk FOREIGN KEY (organization_id, logo_document_id)
    REFERENCES documents (organization_id, id) ON DELETE SET NULL (logo_document_id),
  CONSTRAINT training_branding_cover_fk FOREIGN KEY (organization_id, cover_document_id)
    REFERENCES documents (organization_id, id) ON DELETE SET NULL (cover_document_id)
);
DROP TRIGGER IF EXISTS training_branding_set_updated_at ON training_branding;
CREATE TRIGGER training_branding_set_updated_at BEFORE UPDATE ON training_branding
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
SELECT enable_tenant_rls('training_branding');

-- Congo Omega trains in its own green and yellow. Scoped per organization so
-- the insert also passes the tenant policy when the migrator is not a superuser.
DO $$
DECLARE org record;
BEGIN
  FOR org IN SELECT id FROM organizations WHERE slug IN ('congoomega', 'congo-omega') LOOP
    PERFORM set_config('app.organization_id', org.id::text, true);
    INSERT INTO training_branding (organization_id, primary_color, accent_color)
    VALUES (org.id, '#166534', '#eab308')
    ON CONFLICT (organization_id) DO NOTHING;
  END LOOP;
  PERFORM set_config('app.organization_id', '', true);
END $$;

COMMIT;
