BEGIN;

-- Same eligibility as the public venue page. Page by numeric venue ID,
-- returning text so bigint identifiers survive JSON without rounding.
CREATE OR REPLACE FUNCTION public.get_public_venue_sitemap_v1(
  p_after bigint DEFAULT NULL, p_limit integer DEFAULT 1000
)
RETURNS TABLE (location_id text, last_modified timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT r.location::text, max(r.inserted_at)
  FROM public.reviews r
  JOIN public.profiles p ON p.id = r.user_id
  WHERE r.state = 1 AND p.is_public AND NOT p.deleted
    AND r.location IS NOT NULL AND (p_after IS NULL OR r.location > p_after)
  GROUP BY r.location
  ORDER BY r.location
  LIMIT greatest(1, least(coalesce(p_limit, 1000), 1000))
$$;

REVOKE ALL ON FUNCTION public.get_public_venue_sitemap_v1(bigint, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_venue_sitemap_v1(bigint, integer)
  TO service_role;

COMMIT;
