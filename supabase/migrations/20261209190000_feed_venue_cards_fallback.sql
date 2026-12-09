BEGIN;

-- Venue cards, second pass: never call a distant venue "near you", widen the
-- search before giving up, and tell the app when a member's area has no
-- reviewed venues at all so it can invite the first review.
--
-- Returns {"cards": [...], "context": {"basis", "widened", "nearbyEmpty"}}.
--   basis: device (coarse position the app already had), home_city, or
--          default (Vancouver).
--   widened: the venues shown are beyond 25 km of the center.
--   nearbyEmpty: device basis and no venue with an approved review within
--          100 km.
-- Top cards carry distanceKm (device basis only).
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
  -- 100 km, else around the nearest qualifying venue anywhere.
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
         AND NOT (l.id = ANY (v_exclude))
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
               l.location::gis.geography AS geo
          FROM public.locations l
          CROSS JOIN LATERAL (
            SELECT round(avg((r.taste + r.presentation) / 2.0), 1) AS rating,
                   count(*) AS total
              FROM public.reviews r
             WHERE r.location = l.id AND r.state = 1
          ) stats
         WHERE l.location IS NOT NULL
           AND stats.total >= 2
           AND NOT (l.id = ANY (v_exclude))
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
      SELECT COALESCE(jsonb_agg(card ORDER BY rating DESC, total DESC, id), '[]'::jsonb)
        INTO v_top
        FROM (
          SELECT jsonb_build_object(
                   'kind', 'top_near_you',
                   'venueId', id,
                   'distanceKm', CASE WHEN v_basis = 'device' THEN round(d / 1000)::int END
                 ) AS card,
                 rating, total, id
            FROM cand
           WHERE (v_mode = 'local' AND d <= 25000)
              OR (v_mode = 'regional' AND d <= 100000)
              OR (v_mode = 'nearest' AND gis.ST_DWithin(geo, v_anchor, 25000))
           ORDER BY rating DESC, total DESC, id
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

ALTER TABLE public.app_analytics_events DROP CONSTRAINT app_analytics_events_event_name_check;
ALTER TABLE public.app_analytics_events ADD CONSTRAINT app_analytics_events_event_name_check
CHECK (event_name IN ('activity_follow_back','activity_load_error','activity_notification_open','activity_open','activity_page_load','auth_login','auth_session_missing_at_launch','auth_signup','auth_unclassified','auth_unexpected_sign_out','change_avatar','comment_on_review','create_account','delete_review','directory_search','discover_golden_glass_open','discover_map_open','discover_members_open','edit_review','favorite_removed','favorite_save_confirmation_shown','favorite_save_failed','favorite_save_started','favorite_saved','favorites_other_opened','favorites_own_opened','favorites_shortcut_opened','favorites_venue_opened','follow_user','golden_glass_empty','golden_glass_load_failed','golden_glass_loaded','golden_glass_venue_selected','home_city_detected','home_city_onboarding_opened','home_city_onboarding_save_failed','home_city_onboarding_save_started','home_city_onboarding_saved','home_city_permission_denied','home_city_permission_granted','home_city_profile_opened','home_city_profile_saved','home_city_removed','home_city_selected','home_city_skipped','index_filter','index_generate','like_comment','like_review','login','logout','map_search_selected','membership_auth_started','membership_gate_dismissed','membership_gate_opened','mention_selected','mention_submitted','mention_suggestions_opened','new_review','onboarding_completed','onboarding_profile_opened','onboarding_profile_save_failed','onboarding_profile_save_started','onboarding_profile_saved','onboarding_profile_validation_failed','onboarding_quit_completed','onboarding_quit_failed','onboarding_quit_requested','onboarding_terms_accept_failed','onboarding_terms_accept_started','onboarding_terms_decline_failed','onboarding_terms_decline_requested','onboarding_terms_declined','onboarding_terms_opened','profile_favorites_open','profile_regulars_open','report','screen_activity','screen_delete_account','screen_discover','screen_edit_profile','screen_favorite_location','screen_followers','screen_following','screen_golden_glass_info','screen_home','screen_location_claim','screen_location_verification_info','screen_martini_index','screen_member','screen_notifications','screen_passport','screen_passport_info','screen_place_info','screen_profile','screen_review','screen_review_detail','screen_review_share_preview','screen_settings','screen_terms','screen_venue','share_location','share_review','shared_app','venue_save_requested','venue_save_resumed','venue_viewed','view_location','view_profile','visitor_preview_started','feed_venue_card_shown','feed_venue_card_opened','feed_review_prompt_shown','feed_review_prompt_opened'));
INSERT INTO public.feature_usage_catalog(surface,event_name,label,kind) VALUES
('app','feed_review_prompt_shown','Feed first-review prompt shown','action'),
('app','feed_review_prompt_opened','Feed first-review prompt opened','action') ON CONFLICT DO NOTHING;
NOTIFY pgrst, 'reload schema';
COMMIT;
