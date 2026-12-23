-- 215_employee_login_ids.sql
-- Every employee gets a personal 6-digit sign-in ID, unique across LiteHubs,
-- so the phone app needs only "ID + password" (no company code). The ID says
-- nothing about rank or company; what a person may do still comes only from
-- the roles the owner gave them. The matricule (employee_number) is unchanged.

ALTER TABLE employees ADD COLUMN login_code text;
ALTER TABLE employees ADD CONSTRAINT employees_login_code_format
  CHECK (login_code IS NULL OR login_code ~ '^[1-9][0-9]{5}$');

-- Picks a free code across every company (hence SECURITY DEFINER: RLS would
-- otherwise hide other companies' codes and allow a clash).
CREATE OR REPLACE FUNCTION new_employee_login_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  candidate text;
BEGIN
  LOOP
    candidate := (100000 + floor(random() * 900000))::int::text;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM employees WHERE login_code = candidate);
  END LOOP;
  RETURN candidate;
END;
$$;
REVOKE ALL ON FUNCTION new_employee_login_code() FROM PUBLIC;

DO $$
DECLARE
  row record;
BEGIN
  FOR row IN SELECT id FROM employees WHERE login_code IS NULL ORDER BY created_at, id LOOP
    UPDATE employees SET login_code = new_employee_login_code() WHERE id = row.id;
  END LOOP;
END;
$$;

CREATE UNIQUE INDEX employees_login_code_unique ON employees (login_code);

CREATE OR REPLACE FUNCTION employees_assign_login_code()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.login_code IS NULL THEN
    NEW.login_code := new_employee_login_code();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER employees_assign_login_code
  BEFORE INSERT ON employees
  FOR EACH ROW EXECUTE FUNCTION employees_assign_login_code();

-- Sign-in lookup by ID: only the account e-mail and its company, for an active
-- employee with an active membership.
CREATE OR REPLACE FUNCTION employee_login_by_code(p_code text)
RETURNS TABLE (email text, organization_slug text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT u.email::text, o.slug::text
    FROM employees e
    JOIN organizations o ON o.id = e.organization_id
    JOIN organization_members m
      ON m.organization_id = e.organization_id
     AND m.id = e.member_id
     AND m.status = 'active'
    JOIN users u ON u.id = m.user_id
   WHERE e.login_code = btrim(p_code)
     AND e.employment_status <> 'terminated'
   LIMIT 1
$$;
REVOKE ALL ON FUNCTION employee_login_by_code(text) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'litehubs_app') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION new_employee_login_code() TO litehubs_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION employee_login_by_code(text) TO litehubs_app';
  END IF;
END;
$$;
