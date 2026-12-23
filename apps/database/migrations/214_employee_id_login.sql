-- 214_employee_id_login.sql
-- Sign-in with the company code and an employee ID (phone app, service
-- tablets). Sign-in happens before any organization is chosen, so the
-- employees table (RLS) cannot be read directly. This narrow function returns
-- only the e-mail of the matching active account, which the API then checks
-- with the normal password flow (same lockout, same audit, same error).

CREATE OR REPLACE FUNCTION employee_login_email(
  p_organization_slug text,
  p_employee_number text
)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT u.email
    FROM organizations o
    JOIN employees e
      ON e.organization_id = o.id
     AND upper(e.employee_number) = upper(btrim(p_employee_number))
     AND e.employment_status <> 'terminated'
    JOIN organization_members m
      ON m.organization_id = e.organization_id
     AND m.id = e.member_id
     AND m.status = 'active'
    JOIN users u ON u.id = m.user_id
   WHERE o.slug = lower(btrim(p_organization_slug))
   LIMIT 1
$$;

REVOKE ALL ON FUNCTION employee_login_email(text, text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'litehubs_app') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION employee_login_email(text, text) TO litehubs_app';
  END IF;
END;
$$;
