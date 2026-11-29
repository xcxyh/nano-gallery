BEGIN;

CREATE TABLE public.image_generation_requests (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  image_count integer NOT NULL CHECK (image_count BETWEEN 1 AND 3),
  started_at timestamptz NOT NULL,
  finished_at timestamptz
);
CREATE INDEX image_generation_requests_owner_time ON public.image_generation_requests(owner_id, started_at DESC);
ALTER TABLE public.image_generation_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.image_generation_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.image_generation_requests TO service_role;

CREATE FUNCTION public.claim_image_generation(request_id uuid, user_id uuid, amount integer)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE account_role text;
DECLARE requested_at timestamptz;
DECLARE latest_request timestamptz;
DECLARE requested_images bigint;
BEGIN
  IF amount IS NULL OR amount NOT BETWEEN 1 AND 3 THEN RETURN 'generationFailed'; END IF;
  SELECT role INTO account_role FROM profiles WHERE id = user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'generationFailed'; END IF;
  IF account_role = 'admin' THEN RETURN 'allowed'; END IF;

  requested_at := clock_timestamp();
  DELETE FROM image_generation_requests WHERE owner_id = user_id AND started_at <= requested_at - interval '24 hours';
  IF EXISTS (SELECT 1 FROM image_generation_requests WHERE owner_id = user_id
    AND finished_at IS NULL AND started_at > requested_at - interval '15 minutes') THEN
    RETURN 'generationInProgress';
  END IF;

  SELECT max(started_at), coalesce(sum(image_count), 0) INTO latest_request, requested_images
    FROM image_generation_requests WHERE owner_id = user_id;
  IF requested_images + amount > 30 THEN RETURN 'dailyGenerationLimit'; END IF;
  IF latest_request > requested_at - interval '15 seconds' THEN RETURN 'generationCooldown'; END IF;

  INSERT INTO image_generation_requests(id, owner_id, image_count, started_at)
    VALUES (request_id, user_id, amount, requested_at);
  RETURN 'allowed';
END;
$$;

REVOKE ALL ON FUNCTION public.claim_image_generation(uuid,uuid,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_image_generation(uuid,uuid,integer) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
