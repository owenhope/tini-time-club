BEGIN;

-- Venue cards, third pass: the app shows cards more often (after the 2nd
-- review, then every 3), so recently shown venues now rotate to the back of
-- the top list instead of being excluded. Saved-place news still skips venues
-- shown in the last week. Response shape is unchanged.
CREATE OR REPLACE FUNCTION public.get_feed_venue_cards_v1(
  p_lat double precision DEFAULT NULL,
  p_lon double precision DEFAULT NULL,
  p_exclude_venue_ids bigint[] DEFAULT '{}',
  p_limit integer DEFAULT 5
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, gis, pg_temp
AS $$
DECLARE
  v_viewer uuid := auth.uid();
  v_limit integer := greatest(1, least(COALESCE(p_limit, 5), 10));
  v_exclude bigint[] := COALESCE(p_exclude_venue_ids, '{}');
  v_center gis.geography;
  v_basis text;
  v_widened boolean := false;
  v_nearby_empty boolean := false;
  v_news jsonb := '[]'::jsonb;
  v_top jsonb := '[]'::jsonb;
  v_mode text;
  v_anchor gis.geography;
BEGIN
  IF p_lat BETWEEN -90 AND 90 AND p_lon BETWEEN -180 AND 180 THEN
    v_center := gis.ST_SetSRID(gis.ST_MakePoint(p_lon, p_lat), 4326)::gis.geography;
    v_basis := 'device';
  END IF;
  IF v_center IS NULL AND v_viewer IS NOT NULL THEN
    SELECT gis.ST_SetSRID(gis.ST_MakePoint(rg.center_lon, rg.center_lat), 4326)::gis.geography
      INTO v_center
      FROM public.profiles pr
      JOIN public.regions rg
        ON lower(rg.name) = lower(btrim(pr.home_city->>'name'))
     WHERE pr.id = v_viewer AND pr.home_city IS NOT NULL
     ORDER BY rg.enabled DESC, rg.id
     LIMIT 1;
    IF v_center IS NOT NULL THEN v_basis := 'home_city'; END IF;
  END IF;
  IF v_center IS NULL THEN
    SELECT gis.ST_SetSRID(gis.ST_MakePoint(rg.center_lon, rg.center_lat), 4326)::gis.geography
      INTO v_center
      FROM public.regions rg
     WHERE rg.slug = 'vancouver';
    IF v_center IS NOT NULL THEN v_basis := 'default'; END IF;
  END IF;

  IF v_basis = 'device' THEN
    v_nearby_empty := NOT EXISTS (
      SELECT 1 FROM public.locations l
       WHERE l.location IS NOT NULL
         AND gis.ST_DWithin(l.location::gis.geography, v_center, 100000)
         AND EXISTS (SELECT 1 FROM public.reviews r WHERE r.location = l.id AND r.state = 1)
    );
  END IF;

  -- News at your places: recent approved reviews by others at saved venues.
  IF v_viewer IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(card ORDER BY latest DESC), '[]'::jsonb)
      INTO v_news
      FROM (
        SELECT jsonb_build_object(
                 'kind', 'saved_place_news',
                 'venueId', f.location_id,
                 'newReviewCount', count(*),
                 'latestReviewAt', max(r.inserted_at)
               ) AS card,
               max(r.inserted_at) AS latest
          FROM public.location_favorites f
          JOIN public.reviews r
            ON r.location = f.location_id
           AND r.state = 1
           AND r.user_id <> v_viewer
           AND r.inserted_at > greatest(f.saved_at, now() - interval '14 days')
          JOIN public.profiles author
            ON author.id = r.user_id AND author.deleted = false
         WHERE f.profile_id = v_viewer
           AND NOT (f.location_id = ANY (v_exclude))
           AND NOT EXISTS (
             SELECT 1 FROM public.blocks b
              WHERE (b.blocker_id = v_viewer AND b.blocked_id = r.user_id)
                 OR (b.blocker_id = r.user_id AND b.blocked_id = v_viewer)
           )
         GROUP BY f.location_id
         ORDER BY latest DESC
         LIMIT 2
      ) news;
  END IF;

  -- Top venues: within 25 km of the center if any qualify, else within
  -- 100 km, else around the nearest qualifying venue anywhere. Venues the app
  -- showed recently (p_exclude_venue_ids) are not excluded but go last, so
  -- cards rotate instead of running out, and having seen every local venue
  -- never widens the search to another city.
  IF v_center IS NOT NULL THEN
    WITH cand AS (
      SELECT l.id, l.location::gis.geography AS geo, stats.rating, stats.total,
             gis.ST_Distance(l.location::gis.geography, v_center) AS d
        FROM public.locations l
        CROSS JOIN LATERAL (
          SELECT round(avg((r.taste + r.presentation) / 2.0), 1) AS rating,
                 count(*) AS total
            FROM public.reviews r
           WHERE r.location = l.id AND r.state = 1
        ) stats
       WHERE l.location IS NOT NULL
         AND stats.total >= 2
         AND NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(v_news) n
            WHERE (n->>'venueId')::bigint = l.id
         )
         AND (
           v_viewer IS NULL OR (
             NOT EXISTS (SELECT 1 FROM public.reviews mine
                          WHERE mine.location = l.id AND mine.user_id = v_viewer)
             AND NOT EXISTS (SELECT 1 FROM public.location_favorites fav
                              WHERE fav.location_id = l.id AND fav.profile_id = v_viewer)
           )
         )
    )
    SELECT CASE WHEN min(d) <= 25000 THEN 'local'
                WHEN min(d) <= 100000 THEN 'regional'
                ELSE 'nearest' END,
           (array_agg(geo ORDER BY d))[1]
      INTO v_mode, v_anchor
      FROM cand;

    IF v_mode IS NOT NULL THEN
      v_widened := v_mode <> 'local';
      WITH cand AS (
        SELECT l.id, stats.rating, stats.total,
               gis.ST_Distance(l.location::gis.geography, v_center) AS d,
               l.location::gis.geography AS geo,
               (l.id = ANY (v_exclude)) AS seen
          FROM public.locations l
          CROSS JOIN LATERAL (
            SELECT round(avg((r.taste + r.presentation) / 2.0), 1) AS rating,
                   count(*) AS total
              FROM public.reviews r
             WHERE r.location = l.id AND r.state = 1
          ) stats
         WHERE l.location IS NOT NULL
           AND stats.total >= 2
           AND NOT EXISTS (
             SELECT 1 FROM jsonb_array_elements(v_news) n
              WHERE (n->>'venueId')::bigint = l.id
           )
           AND (
             v_viewer IS NULL OR (
               NOT EXISTS (SELECT 1 FROM public.reviews mine
                            WHERE mine.location = l.id AND mine.user_id = v_viewer)
               AND NOT EXISTS (SELECT 1 FROM public.location_favorites fav
                                WHERE fav.location_id = l.id AND fav.profile_id = v_viewer)
             )
           )
      )
      SELECT COALESCE(jsonb_agg(card ORDER BY seen, rating DESC, total DESC, id), '[]'::jsonb)
        INTO v_top
        FROM (
          SELECT jsonb_build_object(
                   'kind', 'top_near_you',
                   'venueId', id,
                   'distanceKm', CASE WHEN v_basis = 'device' THEN round(d / 1000)::int END
                 ) AS card,
                 seen, rating, total, id
            FROM cand
           WHERE (v_mode = 'local' AND d <= 25000)
              OR (v_mode = 'regional' AND d <= 100000)
              OR (v_mode = 'nearest' AND gis.ST_DWithin(geo, v_anchor, 25000))
           ORDER BY seen, rating DESC, total DESC, id
           LIMIT v_limit
        ) top;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'cards', COALESCE((
      SELECT jsonb_agg(
               c.card || jsonb_build_object(
                 'venue', jsonb_build_object(
                   'id', lr.id,
                   'name', lr.name,
                   'address', lr.address,
                   'rating', lr.rating,
                   'totalRatings', lr.total_ratings,
                   'isGoldenGlass', lr.is_golden_glass,
                   'goldenGlassRank', (SELECT min(g.rank) FROM public.golden_glass_snapshot g
                                        WHERE g.location_id = lr.id)
                 )
               ) ORDER BY c.ord
             )
        FROM (
          SELECT card, ord
            FROM jsonb_array_elements(v_news || v_top) WITH ORDINALITY AS e(card, ord)
           ORDER BY ord
           LIMIT v_limit
        ) c
        JOIN public.location_ratings lr ON lr.id = (c.card->>'venueId')::bigint
    ), '[]'::jsonb),
    'context', jsonb_build_object(
      'basis', v_basis,
      'widened', v_widened,
      'nearbyEmpty', v_nearby_empty
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_feed_venue_cards_v1(double precision, double precision, bigint[], integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_feed_venue_cards_v1(double precision, double precision, bigint[], integer)
  TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
