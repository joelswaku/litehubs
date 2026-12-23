-- 217_checklist_record_items.sql
-- A checklist point can be a farm record ("Saisir la mortalité du lot"):
-- the value goes to the poultry / pig / crop register, and the point ticks
-- itself when that record already exists for the site and day — nothing is
-- entered twice.

ALTER TABLE checklist_template_items
  ADD COLUMN record_module text,
  ADD COLUMN record_resource text;

ALTER TABLE checklist_template_items DROP CONSTRAINT checklist_template_items_response_check;
ALTER TABLE checklist_template_items ADD CONSTRAINT checklist_template_items_response_check
  CHECK (response_type IN ('boolean', 'number', 'text', 'choice', 'photo', 'record'));
ALTER TABLE checklist_template_items ADD CONSTRAINT checklist_template_items_record_module_check
  CHECK (record_module IS NULL OR record_module IN ('poultry', 'pigs', 'agriculture'));
ALTER TABLE checklist_template_items ADD CONSTRAINT checklist_template_items_record_link_check
  CHECK ((response_type = 'record') = (record_module IS NOT NULL AND record_resource IS NOT NULL));
