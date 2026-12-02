BEGIN;
ALTER TABLE public.app_analytics_events
  ADD COLUMN journey_id uuid,
  ADD COLUMN venue_id bigint,
  ADD COLUMN journey_source text,
  ADD CONSTRAINT app_analytics_venue_journey_check CHECK (
    (journey_id IS NULL AND venue_id IS NULL AND journey_source IS NULL) OR
    (journey_id IS NOT NULL AND venue_id IS NOT NULL AND venue_id > 0 AND journey_source IS NOT NULL AND journey_source IN ('venue','shared_venue'))
  );
CREATE INDEX app_analytics_venue_journey_idx ON public.app_analytics_events(app_environment, journey_id, occurred_at) WHERE journey_id IS NOT NULL;
ALTER TABLE public.app_analytics_events DROP CONSTRAINT app_analytics_events_event_name_check;
ALTER TABLE public.app_analytics_events ADD CONSTRAINT app_analytics_events_event_name_check
CHECK (event_name IN ('screen_home', 'screen_discover', 'screen_profile', 'screen_passport', 'screen_settings', 'screen_favorite_location', 'screen_edit_profile', 'screen_notifications', 'screen_martini_index', 'screen_activity', 'screen_review', 'screen_review_share_preview', 'screen_golden_glass_info', 'screen_location_verification_info', 'screen_passport_info', 'screen_location_claim', 'screen_place_info', 'screen_delete_account', 'screen_terms', 'screen_venue', 'screen_member', 'screen_review_detail', 'screen_followers', 'screen_following', 'discover_map_open', 'discover_golden_glass_open', 'discover_members_open', 'map_search_selected', 'directory_search', 'index_filter', 'index_generate', 'favorite_saved', 'favorite_removed', 'profile_favorites_open', 'profile_regulars_open', 'login', 'create_account', 'shared_app', 'share_review', 'share_location', 'new_review', 'edit_review', 'like_review', 'like_comment', 'view_location', 'comment_on_review', 'follow_user', 'view_profile', 'change_avatar', 'report', 'delete_review', 'logout', 'activity_open', 'activity_notification_open', 'activity_follow_back', 'activity_page_load', 'activity_load_error', 'visitor_preview_started', 'membership_gate_opened', 'membership_gate_dismissed', 'membership_auth_started', 'onboarding_completed', 'auth_unexpected_sign_out', 'auth_session_missing_at_launch', 'mention_suggestions_opened', 'mention_selected', 'mention_submitted','home_city_onboarding_opened','home_city_profile_opened','home_city_permission_granted','home_city_permission_denied','home_city_detected','home_city_selected','home_city_onboarding_saved','home_city_profile_saved','home_city_removed','home_city_skipped','onboarding_profile_opened','onboarding_profile_save_started','onboarding_profile_saved','onboarding_profile_save_failed','onboarding_profile_validation_failed','home_city_onboarding_save_started','home_city_onboarding_save_failed','onboarding_terms_opened','onboarding_terms_accept_started','onboarding_terms_accept_failed','onboarding_terms_decline_requested','onboarding_terms_declined','onboarding_terms_decline_failed','onboarding_quit_requested','onboarding_quit_completed','onboarding_quit_failed','auth_signup','auth_login','auth_unclassified','venue_viewed','venue_save_requested','venue_save_resumed','favorite_save_started','favorite_save_failed'));
INSERT INTO public.feature_usage_catalog(surface,event_name,label,kind) VALUES
('app','venue_viewed','Venue journey viewed','action'),
('app','venue_save_requested','Visitor requested venue save','action'),
('app','venue_save_resumed','Venue save resumed after authentication','action'),
('app','favorite_save_started','Favorite save started','action'),
('app','favorite_save_failed','Favorite save failed','action')
ON CONFLICT DO NOTHING;
NOTIFY pgrst, 'reload schema';
COMMIT;
