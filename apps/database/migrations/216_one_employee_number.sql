-- 216_one_employee_number.sql
-- One number per employee: the personal 6-digit ID (migration 215) is now
-- also the matricule printed on documents and used to clock in. Old payslips
-- and PDFs keep the number they were issued with.

UPDATE employees
   SET employee_number = login_code
 WHERE login_code IS NOT NULL
   AND employee_number IS DISTINCT FROM login_code;

-- New employees: the ID is chosen once and copied into the matricule.
CREATE OR REPLACE FUNCTION employees_assign_login_code()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.login_code IS NULL THEN
    NEW.login_code := CASE
      -- the API already picked a free code with new_employee_login_code();
      -- the unique index still refuses any clash
      WHEN NEW.employee_number ~ '^[1-9][0-9]{5}$' THEN NEW.employee_number
      ELSE new_employee_login_code()
    END;
  END IF;
  NEW.employee_number := NEW.login_code;
  RETURN NEW;
END;
$$;

-- The two stay the same when a file is edited.
CREATE OR REPLACE FUNCTION employees_keep_one_number()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.login_code := OLD.login_code;
  NEW.employee_number := OLD.login_code;
  RETURN NEW;
END;
$$;

CREATE TRIGGER employees_keep_one_number
  BEFORE UPDATE OF employee_number, login_code ON employees
  FOR EACH ROW
  WHEN (OLD.login_code IS NOT NULL)
  EXECUTE FUNCTION employees_keep_one_number();
