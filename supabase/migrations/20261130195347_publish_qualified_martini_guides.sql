BEGIN;

-- Publication is permanent. The ranking snapshot can shrink or be replaced
-- without changing a previously published guide URL.
CREATE TABLE IF NOT EXISTS public.published_martini_guides (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  region_id bigint UNIQUE REFERENCES public.regions(id) ON DELETE SET NULL,
  city_name text NOT NULL CHECK (btrim(city_name) <> ''),
  published_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.published_martini_guides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.published_martini_guides FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.published_martini_guides TO service_role;

-- Seed the already published URL even if its source region has been removed.
INSERT INTO public.published_martini_guides (slug, region_id, city_name)
VALUES ('vancouver', (SELECT id FROM public.regions WHERE slug = 'vancouver'), 'Vancouver')
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.publish_qualified_martini_guides()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.published_martini_guides (slug, region_id, city_name)
  SELECT region.slug, region.id, region.name
  FROM public.regions region
  JOIN public.golden_glass_snapshot snapshot ON snapshot.region_id = region.id
  WHERE region.enabled
    AND region.slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    AND btrim(region.name) <> ''
  GROUP BY region.id, region.slug, region.name
  HAVING count(*) >= 3
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_qualified_martini_guides() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER publish_qualified_martini_guides
AFTER INSERT ON public.golden_glass_snapshot
FOR EACH STATEMENT EXECUTE FUNCTION public.publish_qualified_martini_guides();

-- Backfill regions already eligible without changing or refreshing any rankings.
INSERT INTO public.published_martini_guides (slug, region_id, city_name)
SELECT region.slug, region.id, region.name
FROM public.regions region
JOIN public.golden_glass_snapshot snapshot ON snapshot.region_id = region.id
WHERE region.enabled
  AND region.slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  AND btrim(region.name) <> ''
GROUP BY region.id, region.slug, region.name
HAVING count(*) >= 3
ON CONFLICT DO NOTHING;

COMMIT;
