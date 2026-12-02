BEGIN;
-- Remove inherited/default grants explicitly. The owner may run scheduled
-- refreshes; anonymous and ordinary member roles must never trigger writes.
REVOKE ALL ON FUNCTION public.refresh_golden_glass_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_golden_glass_v1() TO service_role;
CREATE OR REPLACE FUNCTION public.refresh_golden_glass_v1()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF COALESCE(auth.role(), '') NOT IN ('', 'service_role') THEN
    RAISE EXCEPTION 'Golden Glass refresh is service-role only'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.golden_glass_snapshot WHERE true;

  INSERT INTO public.golden_glass_snapshot (
    region_id, location_id, rank, raw_overall, adjusted_score,
    distinct_reviewers, latest_review_at, refreshed_at
  )
  WITH member_contributions AS (
    SELECT l.region_id, l.id AS location_id, r.user_id,
      avg((r.taste + r.presentation) / 2.0)::numeric AS member_overall,
      max(r.inserted_at) AS latest_review_at
    FROM public.locations l
    JOIN public.regions region
      ON region.id = l.region_id AND region.enabled = true
    JOIN public.reviews r ON r.location = l.id AND r.state = 1
    JOIN public.profiles p ON p.id = r.user_id AND p.deleted = false
    WHERE l.golden_glass_eligible = true
    GROUP BY l.region_id, l.id, r.user_id
  ),
  region_stats AS (
    SELECT region_id, avg(member_overall) AS region_c
    FROM member_contributions
    GROUP BY region_id
  ),
  global_stats AS (
    SELECT avg(all_contributions.member_overall) AS global_c
    FROM (
      SELECT r.location, r.user_id,
        avg((r.taste + r.presentation) / 2.0)::numeric AS member_overall
      FROM public.reviews r
      JOIN public.locations l ON l.id = r.location
      JOIN public.profiles p ON p.id = r.user_id AND p.deleted = false
      WHERE r.state = 1
      GROUP BY r.location, r.user_id
    ) all_contributions
  ),
  candidates AS (
    SELECT contributions.region_id, contributions.location_id,
      avg(contributions.member_overall)::numeric AS raw_overall,
      count(*)::integer AS distinct_reviewers,
      max(contributions.latest_review_at) AS latest_review_at
    FROM member_contributions contributions
    GROUP BY contributions.region_id, contributions.location_id
    HAVING count(*) >= 3
  ),
  scored AS (
    SELECT candidates.*,
      (
        (candidates.distinct_reviewers::numeric /
          (candidates.distinct_reviewers + 3)) * candidates.raw_overall
        + (3::numeric /
          (candidates.distinct_reviewers + 3)) *
          coalesce(region_stats.region_c, global_stats.global_c, 3)
      ) AS adjusted_score
    FROM candidates
    LEFT JOIN region_stats ON region_stats.region_id = candidates.region_id
    CROSS JOIN global_stats
  ),
  ordered AS (
    SELECT scored.*,
      row_number() OVER (
        PARTITION BY scored.region_id
        ORDER BY scored.adjusted_score DESC,
          scored.distinct_reviewers DESC,
          scored.raw_overall DESC,
          scored.latest_review_at DESC,
          scored.location_id ASC
      ) AS calculated_rank
    FROM scored
  )
  SELECT ordered.region_id, ordered.location_id,
    ordered.calculated_rank::smallint,
    round(ordered.raw_overall, 1), ordered.adjusted_score,
    ordered.distinct_reviewers, ordered.latest_review_at, now()
  FROM ordered
  WHERE ordered.calculated_rank <= 10;
END;
$$;


-- A separate public projection: no reviewer identities, images, or raw scores
-- used internally for weighting. Snapshot order and ranking rules stay intact.
CREATE FUNCTION public.get_public_golden_glass_v1(p_region_id bigint)
RETURNS TABLE(region_id bigint, location_id bigint, venue_name text, address text,
 neighborhood text, raw_overall numeric, distinct_reviewers integer,
 latest_review_at timestamptz, refreshed_at timestamptz,
 is_golden_glass boolean, is_location_verified boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT s.region_id, s.location_id, l.name, l.address, l.neighborhood,
 s.raw_overall, s.distinct_reviewers, s.latest_review_at, s.refreshed_at,
 true, public.is_location_verified(l.id)
 FROM public.golden_glass_snapshot s
 JOIN public.regions r ON r.id=s.region_id AND r.enabled
 JOIN public.locations l ON l.id=s.location_id AND l.golden_glass_eligible
 WHERE s.region_id=p_region_id
 ORDER BY s.rank LIMIT 10;
$$;
REVOKE ALL ON FUNCTION public.get_public_golden_glass_v1(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_golden_glass_v1(bigint) TO anon, authenticated, service_role;
-- Keep the original member interface protected, including default grants.
REVOKE ALL ON FUNCTION public.get_golden_glass_v1(bigint) FROM PUBLIC, anon;

ALTER TABLE public.app_analytics_events DROP CONSTRAINT app_analytics_venue_journey_check;
ALTER TABLE public.app_analytics_events ADD CONSTRAINT app_analytics_venue_journey_check CHECK (
 (journey_id IS NULL AND venue_id IS NULL AND journey_source IS NULL) OR
 (journey_id IS NOT NULL AND venue_id IS NOT NULL AND venue_id > 0 AND journey_source IS NOT NULL AND journey_source IN ('venue','shared_venue','golden_glass'))
);
ALTER TABLE public.app_analytics_events DROP CONSTRAINT app_analytics_events_event_name_check;
ALTER TABLE public.app_analytics_events ADD CONSTRAINT app_analytics_events_event_name_check
CHECK (event_name IN ('screen_home', 'screen_discover', 'screen_profile', 'screen_passport', 'screen_settings', 'screen_favorite_location', 'screen_edit_profile', 'screen_notifications', 'screen_martini_index', 'screen_activity', 'screen_review', 'screen_review_share_preview', 'screen_golden_glass_info', 'screen_location_verification_info', 'screen_passport_info', 'screen_location_claim', 'screen_place_info', 'screen_delete_account', 'screen_terms', 'screen_venue', 'screen_member', 'screen_review_detail', 'screen_followers', 'screen_following', 'discover_map_open', 'discover_golden_glass_open', 'discover_members_open', 'map_search_selected', 'directory_search', 'index_filter', 'index_generate', 'favorite_saved', 'favorite_removed', 'profile_favorites_open', 'profile_regulars_open', 'login', 'create_account', 'shared_app', 'share_review', 'share_location', 'new_review', 'edit_review', 'like_review', 'like_comment', 'view_location', 'comment_on_review', 'follow_user', 'view_profile', 'change_avatar', 'report', 'delete_review', 'logout', 'activity_open', 'activity_notification_open', 'activity_follow_back', 'activity_page_load', 'activity_load_error', 'visitor_preview_started', 'membership_gate_opened', 'membership_gate_dismissed', 'membership_auth_started', 'onboarding_completed', 'auth_unexpected_sign_out', 'auth_session_missing_at_launch', 'mention_suggestions_opened', 'mention_selected', 'mention_submitted','home_city_onboarding_opened','home_city_profile_opened','home_city_permission_granted','home_city_permission_denied','home_city_detected','home_city_selected','home_city_onboarding_saved','home_city_profile_saved','home_city_removed','home_city_skipped','onboarding_profile_opened','onboarding_profile_save_started','onboarding_profile_saved','onboarding_profile_save_failed','onboarding_profile_validation_failed','home_city_onboarding_save_started','home_city_onboarding_save_failed','onboarding_terms_opened','onboarding_terms_accept_started','onboarding_terms_accept_failed','onboarding_terms_decline_requested','onboarding_terms_declined','onboarding_terms_decline_failed','onboarding_quit_requested','onboarding_quit_completed','onboarding_quit_failed','auth_signup','auth_login','auth_unclassified','venue_viewed','venue_save_requested','venue_save_resumed','favorite_save_started','favorite_save_failed','golden_glass_loaded','golden_glass_empty','golden_glass_load_failed','golden_glass_venue_selected'));
INSERT INTO public.feature_usage_catalog(surface,event_name,label,kind) VALUES
('app','golden_glass_loaded','Golden Glass loaded','action'),
('app','golden_glass_empty','Golden Glass empty','action'),
('app','golden_glass_load_failed','Golden Glass load failed','action'),
('app','golden_glass_venue_selected','Golden Glass venue selected','action') ON CONFLICT DO NOTHING;
NOTIFY pgrst, 'reload schema';
COMMIT;
