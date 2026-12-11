BEGIN;

-- An upload path is unique per draft. Keep the original result even after
-- the member replaces the photo, so a retry cannot publish the review twice.
CREATE TABLE public.review_publish_receipts (
  member_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  upload_path text NOT NULL,
  review_id bigint UNIQUE NOT NULL REFERENCES public.reviews(id) ON DELETE CASCADE,
  result jsonb NOT NULL,
  PRIMARY KEY (member_id, upload_path)
);
ALTER TABLE public.review_publish_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_publish_receipts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.publish_review_v3(
  p_image_url text,
  p_location_id bigint DEFAULT NULL,
  p_location_name text DEFAULT NULL,
  p_location_address text DEFAULT NULL,
  p_place_id text DEFAULT NULL,
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_spirit_id bigint DEFAULT NULL,
  p_type_id bigint DEFAULT NULL,
  p_taste numeric DEFAULT NULL,
  p_presentation numeric DEFAULT NULL,
  p_comment text DEFAULT '',
  p_mentions jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  receipt jsonb;
BEGIN
  IF actor IS NULL OR split_part(p_image_url, '/', 1) IS DISTINCT FROM actor::text
     OR length(p_image_url) > 512 THEN
    RAISE EXCEPTION 'Invalid review upload' USING ERRCODE = '22023';
  END IF;
  -- Match the member lock taken inside publish_review_v1.
  PERFORM pg_advisory_xact_lock(hashtextextended('publish-profile:' || actor::text, 0));
  SELECT result INTO receipt FROM public.review_publish_receipts
    WHERE member_id = actor AND upload_path = p_image_url;
  IF FOUND THEN RETURN receipt; END IF;

  receipt := public.publish_review_v2(
    p_image_url, p_location_id, p_location_name, p_location_address,
    p_place_id, p_latitude, p_longitude, p_spirit_id, p_type_id,
    p_taste, p_presentation, p_comment, p_mentions
  );
  INSERT INTO public.review_publish_receipts(member_id, upload_path, review_id, result)
    VALUES (actor, p_image_url, (receipt->>'reviewId')::bigint, receipt);
  RETURN receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_review_v3(
  text, bigint, text, text, text, double precision, double precision,
  bigint, bigint, numeric, numeric, text, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_review_v3(
  text, bigint, text, text, text, double precision, double precision,
  bigint, bigint, numeric, numeric, text, jsonb
) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.update_review_v3(
  p_review_id bigint,
  p_expected_image_url text,
  p_image_url text,
  p_location_id bigint,
  p_spirit_id bigint,
  p_type_id bigint,
  p_taste numeric,
  p_presentation numeric,
  p_comment text,
  p_mentions jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_path text;
BEGIN
  SELECT image_url INTO current_path FROM public.reviews
    WHERE id = p_review_id AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Review unavailable' USING ERRCODE = '42501';
  END IF;
  IF current_path IS DISTINCT FROM p_expected_image_url THEN
    RAISE EXCEPTION 'Review photo changed. Reopen the review.' USING ERRCODE = 'PT409';
  END IF;
  RETURN public.update_review_v2(p_review_id, p_image_url, p_location_id,
    p_spirit_id, p_type_id, p_taste, p_presentation, p_comment, p_mentions);
END;
$$;

REVOKE ALL ON FUNCTION public.update_review_v3(
  bigint, text, text, bigint, bigint, bigint, numeric, numeric, text, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_review_v3(
  bigint, text, text, bigint, bigint, bigint, numeric, numeric, text, jsonb
) TO authenticated, service_role;

COMMIT;
