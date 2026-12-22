-- Pin search_path on tenant helpers so SECURITY DEFINER (and uid) cannot
-- inherit a caller path. Empty path + schema-qualified names only.
-- Do not replace Neon auth.uid() (pg_session_jwt).

CREATE OR REPLACE FUNCTION captain.uid()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid
$$;

GRANT EXECUTE ON FUNCTION captain.uid() TO PUBLIC;
GRANT EXECUTE ON FUNCTION captain.uid() TO captain_app;

CREATE OR REPLACE FUNCTION captain.household_ids_for_user()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT id FROM public.households WHERE owner_id = captain.uid()
  UNION
  SELECT household_id FROM public.household_members WHERE user_id = captain.uid()
$$;

CREATE OR REPLACE FUNCTION captain.household_admin_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT id FROM public.households WHERE owner_id = captain.uid()
  UNION
  SELECT household_id FROM public.household_members
  WHERE user_id = captain.uid() AND role IN ('owner', 'admin')
$$;

REVOKE ALL ON FUNCTION captain.household_ids_for_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION captain.household_admin_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION captain.household_ids_for_user() TO captain_app;
GRANT EXECUTE ON FUNCTION captain.household_admin_ids() TO captain_app;
