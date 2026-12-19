-- 206_personal_finance_schedules.sql
-- "Mes finances": recurring entries can repeat every month, every two weeks
-- (paycheck) or every week, from a first date, and are recorded by themselves
-- on their date. A generated entry the owner deletes is remembered as skipped,
-- so it is not generated again.

BEGIN;

ALTER TABLE personal_finance_recurring
  ADD COLUMN IF NOT EXISTS frequency   text NOT NULL DEFAULT 'monthly'
    CHECK (frequency IN ('monthly', 'biweekly', 'weekly')),
  -- First date of a weekly / two-weekly series (pay day).
  ADD COLUMN IF NOT EXISTS anchor_on   date,
  ADD COLUMN IF NOT EXISTS ends_on     date,
  ADD COLUMN IF NOT EXISTS auto_record boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS personal_finance_recurring_skips (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  recurring_id    uuid NOT NULL,
  -- Same key as personal_finance_transactions.recurring_month.
  occurrence_on   date NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, recurring_id, occurrence_on),
  CONSTRAINT personal_finance_recurring_skips_recurring_fk FOREIGN KEY (organization_id, recurring_id)
    REFERENCES personal_finance_recurring(organization_id, id) ON DELETE CASCADE
);
SELECT enable_tenant_rls('personal_finance_recurring_skips');

COMMIT;
