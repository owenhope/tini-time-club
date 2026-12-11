BEGIN;

-- The Members header includes deleted accounts. Passport tiers exclude them.
CREATE OR REPLACE FUNCTION public.get_admin_member_summary_v1()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'total', count(*),
    'verified', count(*) FILTER (WHERE is_verified),
    'deleted', count(*) FILTER (WHERE deleted),
    'tiers', jsonb_build_array(
      count(*) FILTER (WHERE NOT deleted AND coalesce(passport_points, 0) < 50),
      count(*) FILTER (WHERE NOT deleted AND passport_points >= 50 AND passport_points < 500),
      count(*) FILTER (WHERE NOT deleted AND passport_points >= 500 AND passport_points < 1000),
      count(*) FILTER (WHERE NOT deleted AND passport_points >= 1000)
    )
  )
  FROM public.profiles
$$;

REVOKE ALL ON FUNCTION public.get_admin_member_summary_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_member_summary_v1() TO service_role;

COMMIT;
