-- Retire Health from rankings while retaining its historical events.
DELETE FROM public.feature_usage_catalog
WHERE surface = 'admin' AND event_name = 'page_health';

INSERT INTO public.feature_usage_catalog (surface, event_name, label, kind) VALUES
  ('admin', 'page_marketing_web', 'Marketing · Web', 'screen'),
  ('admin', 'page_marketing_app_store', 'Marketing · App Store', 'screen'),
  ('admin', 'page_marketing_play_store', 'Marketing · Google Play', 'screen'),
  ('admin', 'page_marketing_social', 'Marketing · Social', 'screen')
ON CONFLICT (surface, event_name) DO UPDATE
SET label = excluded.label, kind = excluded.kind;

ALTER TABLE public.admin_usage_events
  DROP CONSTRAINT IF EXISTS admin_usage_events_event_name_check,
  ADD CONSTRAINT admin_usage_events_event_name_check CHECK (event_name IN (
    'page_dashboard',
    'page_live',
    'page_marketing_web',
    'page_marketing_app_store',
    'page_marketing_play_store',
    'page_marketing_social',
    'page_users',
    'page_reviews',
    'page_places',
    'page_places_map',
    'page_regions',
    'page_golden_glass',
    'page_analytics',
    'page_analytics_growth',
    'page_analytics_engagement',
    'page_analytics_content',
    'page_analytics_passport',
    'page_analytics_features',
    'page_notifications',
    'page_claims',
    'page_inquiries',
    'page_reports',
    'page_emails',
    'page_share_preview',
    'page_health',
    'action_member_verified',
    'action_member_deleted',
    'action_review_status',
    'action_report_status',
    'action_report_resolved',
    'action_place_updated',
    'action_claim_approved',
    'action_claim_rejected',
    'action_place_verified',
    'action_verification_revoked',
    'action_verification_restored',
    'action_manager_added',
    'action_manager_removed',
    'action_region_saved',
    'action_golden_glass_refreshed',
    'action_inquiry_updated',
    'action_notification_sent',
    'action_email_draft_saved',
    'action_email_batch_processed'
  ));
