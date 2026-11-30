BEGIN;

-- Shares retain their existing keys and awards; make their purpose explicit.
UPDATE public.passport_definitions
SET title='Review Shares', unit='review shares',
    hint='Share different reviews. Each review counts once, including copied links and handoffs to another app.'
WHERE metric='shares';

ALTER TABLE public.passport_definitions DROP CONSTRAINT passport_definitions_metric_check;
ALTER TABLE public.passport_definitions ADD CONSTRAINT passport_definitions_metric_check
 CHECK (metric IN ('locations','martinis','combination','type_reviews','spirit_reviews','regulars','comments','likes_received','shares','location_shares','invites','profile_photo','favorite_location','taste_profile','bio','favorites','home_city'));

CREATE TABLE public.location_share_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 location_id bigint NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
 channel text NOT NULL,
 outcome text NOT NULL,
 shared_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX location_share_events_user_location_idx ON public.location_share_events(user_id, location_id);
ALTER TABLE public.location_share_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.location_share_events FROM anon, authenticated;
GRANT ALL ON public.location_share_events TO service_role;

CREATE FUNCTION public.log_location_share(p_location_id bigint, p_channel text, p_outcome text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.profiles WHERE id=auth.uid() AND NOT deleted
 ) THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.locations WHERE id=p_location_id) THEN
   RAISE EXCEPTION 'Location is unavailable' USING ERRCODE='22023';
 END IF;
 IF p_channel IS NULL OR p_channel NOT IN ('sheet','copy_link','instagram_story','instagram_post','message','whatsapp')
 OR p_outcome IS NULL OR p_outcome NOT IN ('opened','opened_with_clipboard','copied','shared','completed','dismissed','unavailable','failed') THEN
   RAISE EXCEPTION 'Invalid share event' USING ERRCODE='22023';
 END IF;
 INSERT INTO public.location_share_events(user_id,location_id,channel,outcome)
 VALUES(auth.uid(),p_location_id,p_channel,p_outcome);
END;
$$;
REVOKE ALL ON FUNCTION public.log_location_share(bigint,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_location_share(bigint,text,text) TO authenticated;

INSERT INTO public.passport_definitions
 (key,series,metric,threshold,points,title,unit,hint,artwork_key,display_order)
SELECT 'location-shares-' || threshold, 'Community', 'location_shares', threshold, points,
 'Location Shares', 'location shares',
 'Share different locations. Each location counts once, including copied links and handoffs to another app.',
 'share-outline', 530 + tier
FROM (VALUES (1,10,1),(10,25,2),(50,50,3),(100,100,4),(500,200,5)) tiers(threshold,points,tier);

-- The system knows that an invitation was shared, not who received it.
-- Reward this once, without implying a verified referral or unique recipient.
INSERT INTO public.passport_definitions
 (key,series,metric,threshold,points,title,unit,hint,artwork_key,display_order)
VALUES ('first-invite','Community','invites',1,10,'Invite a Friend','invitation',
 'Invite a friend to Tini Time Club by sharing an invitation. Earn this stamp once.',
 'person-add-outline',541);

CREATE OR REPLACE FUNCTION public.passport_progress_v1(p_profile_id uuid)
RETURNS TABLE (definition_id uuid, progress integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT d.id,
    CASE d.metric
      WHEN 'locations' THEN (SELECT count(DISTINCT r.location)::integer FROM public.reviews r WHERE r.user_id=p_profile_id AND r.state=1 AND r.location IS NOT NULL)
      WHEN 'martinis' THEN (SELECT count(*)::integer FROM public.reviews r WHERE r.user_id=p_profile_id AND r.state=1)
      WHEN 'combination' THEN (SELECT count(*)::integer FROM public.reviews r WHERE r.user_id=p_profile_id AND r.state=1 AND r.spirit=d.subject_a AND r.type=d.subject_b)
      WHEN 'type_reviews' THEN (SELECT count(*)::integer FROM public.reviews r WHERE r.user_id=p_profile_id AND r.state=1 AND r.type=d.subject_a)
      WHEN 'spirit_reviews' THEN (SELECT count(*)::integer FROM public.reviews r WHERE r.user_id=p_profile_id AND r.state=1 AND r.spirit=d.subject_a)
      WHEN 'favorites' THEN (SELECT count(*)::integer FROM public.location_favorites f WHERE f.profile_id=p_profile_id)
      WHEN 'regulars' THEN (SELECT count(*)::integer FROM public.regular_memberships m WHERE m.profile_id=p_profile_id)
      WHEN 'comments' THEN (SELECT count(*)::integer FROM public.comments c WHERE c.user_id=p_profile_id)
      WHEN 'likes_received' THEN (SELECT count(*)::integer FROM public.likes l JOIN public.reviews r ON r.id=l.review_id WHERE r.user_id=p_profile_id AND r.state=1)
      WHEN 'shares' THEN (SELECT count(DISTINCT s.review_id)::integer FROM public.review_share_events s WHERE s.user_id=p_profile_id AND s.outcome IN ('opened', 'copied', 'shared', 'completed'))
      WHEN 'location_shares' THEN (SELECT count(DISTINCT s.location_id)::integer FROM public.location_share_events s WHERE s.user_id=p_profile_id AND s.outcome IN ('opened', 'opened_with_clipboard', 'copied', 'shared', 'completed'))
      WHEN 'invites' THEN (SELECT least(count(*), 1)::integer FROM public.invite_share_events s WHERE s.user_id=p_profile_id AND s.outcome='shared')
      WHEN 'profile_photo' THEN (SELECT CASE WHEN p.avatar_url IS NOT NULL THEN 1 ELSE 0 END FROM public.profiles p WHERE p.id=p_profile_id)
      WHEN 'favorite_location' THEN (SELECT CASE WHEN p.favorite_location_id IS NOT NULL THEN 1 ELSE 0 END FROM public.profiles p WHERE p.id=p_profile_id)
      WHEN 'taste_profile' THEN (SELECT CASE WHEN jsonb_array_length(public.normalize_favorite_ids(p.favorite_spirits)) > 0 AND jsonb_array_length(public.normalize_favorite_ids(p.favorite_types)) > 0 THEN 1 ELSE 0 END FROM public.profiles p WHERE p.id=p_profile_id)
      WHEN 'home_city' THEN (SELECT CASE WHEN p.home_city IS NOT NULL THEN 1 ELSE 0 END FROM public.profiles p WHERE p.id=p_profile_id)
      WHEN 'bio' THEN (SELECT CASE WHEN length(trim(coalesce(p.bio, ''))) > 0 THEN 1 ELSE 0 END FROM public.profiles p WHERE p.id=p_profile_id)
    END
  FROM public.passport_definitions d WHERE d.enabled;
$$;
REVOKE ALL ON FUNCTION public.passport_progress_v1(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.passport_progress_v1(uuid) TO service_role;


NOTIFY pgrst, 'reload schema';
COMMIT;
