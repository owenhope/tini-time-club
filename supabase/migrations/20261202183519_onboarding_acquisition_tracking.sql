BEGIN;

-- Make the deployment baseline and first-session hook atomic with sign-ins.
LOCK TABLE auth.users, auth.sessions IN SHARE ROW EXCLUSIVE MODE;

-- Existing accounts are a baseline, never retroactively called new signups.
-- Store the first auth session independently of auth.sessions: signing out
-- deletes sessions, but must not make a returning member look new again.
CREATE TABLE public.app_auth_acquisition (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_session_id uuid
);
ALTER TABLE public.app_auth_acquisition ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_auth_acquisition FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.app_auth_acquisition TO service_role;
INSERT INTO public.app_auth_acquisition(user_id) SELECT id FROM auth.users;

CREATE FUNCTION public.remember_app_first_auth_session()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.app_auth_acquisition(user_id, first_session_id)
  VALUES (NEW.user_id, NEW.id) ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.remember_app_first_auth_session() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER remember_app_first_auth_session
AFTER INSERT ON auth.sessions FOR EACH ROW
EXECUTE FUNCTION public.remember_app_first_auth_session();

-- Service-only lookup; the Edge Function supplies a verified user and JWT
-- session_id. An absent mapping is explicitly unknown, never guessed.
CREATE FUNCTION public.classify_app_auth_session(p_user_id uuid, p_session_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN a.user_id IS NULL THEN 'auth_unclassified'
    WHEN a.first_session_id = s.id THEN 'auth_signup'
    ELSE 'auth_login'
  END
  FROM auth.sessions s
  LEFT JOIN public.app_auth_acquisition a ON a.user_id = s.user_id
  WHERE s.id = p_session_id AND s.user_id = p_user_id;
$$;
REVOKE ALL ON FUNCTION public.classify_app_auth_session(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.classify_app_auth_session(uuid,uuid) TO service_role;

ALTER TABLE public.app_analytics_events ADD COLUMN auth_session_id uuid;
-- A token refresh, callback replay, or another device process cannot duplicate
-- a successful authentication within the same app environment.
CREATE UNIQUE INDEX app_analytics_auth_session_unique
ON public.app_analytics_events(auth_session_id, COALESCE(app_environment, 'unknown'))
WHERE auth_session_id IS NOT NULL;

ALTER TABLE public.app_analytics_events DROP CONSTRAINT IF EXISTS app_analytics_events_event_name_check;
ALTER TABLE public.app_analytics_events ADD CONSTRAINT app_analytics_events_event_name_check
CHECK (event_name IN ('screen_home', 'screen_discover', 'screen_profile', 'screen_passport', 'screen_settings', 'screen_favorite_location', 'screen_edit_profile', 'screen_notifications', 'screen_martini_index', 'screen_activity', 'screen_review', 'screen_review_share_preview', 'screen_golden_glass_info', 'screen_location_verification_info', 'screen_passport_info', 'screen_location_claim', 'screen_place_info', 'screen_delete_account', 'screen_terms', 'screen_venue', 'screen_member', 'screen_review_detail', 'screen_followers', 'screen_following', 'discover_map_open', 'discover_golden_glass_open', 'discover_members_open', 'map_search_selected', 'directory_search', 'index_filter', 'index_generate', 'favorite_saved', 'favorite_removed', 'profile_favorites_open', 'profile_regulars_open', 'login', 'create_account', 'shared_app', 'share_review', 'share_location', 'new_review', 'edit_review', 'like_review', 'like_comment', 'view_location', 'comment_on_review', 'follow_user', 'view_profile', 'change_avatar', 'report', 'delete_review', 'logout', 'activity_open', 'activity_notification_open', 'activity_follow_back', 'activity_page_load', 'activity_load_error', 'visitor_preview_started', 'membership_gate_opened', 'membership_gate_dismissed', 'membership_auth_started', 'onboarding_completed', 'auth_unexpected_sign_out', 'auth_session_missing_at_launch', 'mention_suggestions_opened', 'mention_selected', 'mention_submitted','home_city_onboarding_opened','home_city_profile_opened','home_city_permission_granted','home_city_permission_denied','home_city_detected','home_city_selected','home_city_onboarding_saved','home_city_profile_saved','home_city_removed','home_city_skipped','onboarding_profile_opened','onboarding_profile_save_started','onboarding_profile_saved','onboarding_profile_save_failed','onboarding_profile_validation_failed','home_city_onboarding_save_started','home_city_onboarding_save_failed','onboarding_terms_opened','onboarding_terms_accept_started','onboarding_terms_accept_failed','onboarding_terms_decline_requested','onboarding_terms_declined','onboarding_terms_decline_failed','onboarding_quit_requested','onboarding_quit_completed','onboarding_quit_failed','auth_signup','auth_login','auth_unclassified'));


INSERT INTO public.feature_usage_catalog(surface,event_name,label,kind) VALUES
('app','onboarding_profile_opened','Onboarding profile opened','action'),
('app','onboarding_profile_save_started','Onboarding profile save started','action'),
('app','onboarding_profile_saved','Onboarding profile saved','action'),
('app','onboarding_profile_save_failed','Onboarding profile save failed','action'),
('app','onboarding_profile_validation_failed','Onboarding profile validation failed','action'),
('app','home_city_onboarding_save_started','Home city onboarding save started','action'),
('app','home_city_onboarding_save_failed','Home city onboarding save failed','action'),
('app','onboarding_terms_opened','Onboarding terms opened','action'),
('app','onboarding_terms_accept_started','Onboarding terms accept started','action'),
('app','onboarding_terms_accept_failed','Onboarding terms accept failed','action'),
('app','onboarding_terms_decline_requested','Onboarding terms decline requested','action'),
('app','onboarding_terms_declined','Onboarding terms declined','action'),
('app','onboarding_terms_decline_failed','Onboarding terms decline failed','action'),
('app','onboarding_quit_requested','Onboarding quit requested','action'),
('app','onboarding_quit_completed','Onboarding quit completed','action'),
('app','onboarding_quit_failed','Onboarding quit failed','action'),
('app','auth_signup','Auth signup','action'),
('app','auth_login','Auth login','action'),
('app','auth_unclassified','Auth unclassified','action')
ON CONFLICT DO NOTHING;
NOTIFY pgrst, 'reload schema';
COMMIT;
