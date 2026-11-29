BEGIN;

CREATE TABLE public.image_credit_reservations (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reserved_credits integer NOT NULL CHECK (reserved_credits > 0),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  billed_credits integer CHECK (billed_credits BETWEEN 0 AND reserved_credits)
);
CREATE INDEX image_credit_reservations_owner_expiry ON public.image_credit_reservations(owner_id, expires_at);
ALTER TABLE public.image_credit_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.image_credit_reservations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.image_credit_reservations TO service_role;

-- Each old point bought one standard image. Preserve that purchasing power.
UPDATE public.profiles SET credits = coalesce(credits, 3) * 15 WHERE role IS DISTINCT FROM 'admin';
ALTER TABLE public.profiles ALTER COLUMN credits SET DEFAULT 45;

CREATE FUNCTION public.reserve_image_credits(reservation_id uuid, user_id uuid, amount integer)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE balance integer;
DECLARE held bigint;
BEGIN
  IF amount IS NULL OR amount <= 0 THEN RETURN false; END IF;
  SELECT credits INTO balance FROM profiles WHERE id = user_id FOR UPDATE;
  IF balance IS NULL THEN RETURN false; END IF;

  -- Old reservations no longer hold funds. Retain completed rows for a day so a retry can confirm settlement.
  DELETE FROM image_credit_reservations WHERE owner_id = user_id AND expires_at <= now() - interval '1 day';
  SELECT coalesce(sum(reserved_credits), 0) INTO held FROM image_credit_reservations
    WHERE owner_id = user_id AND billed_credits IS NULL AND expires_at > now();
  IF balance - held < amount THEN RETURN false; END IF;

  INSERT INTO image_credit_reservations(id, owner_id, reserved_credits) VALUES (reservation_id, user_id, amount);
  RETURN true;
END;
$$;

CREATE FUNCTION public.settle_image_credits(reservation_id uuid, user_id uuid, amount integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE balance integer;
DECLARE reservation image_credit_reservations%ROWTYPE;
BEGIN
  SELECT credits INTO balance FROM profiles WHERE id = user_id FOR UPDATE;
  SELECT * INTO reservation FROM image_credit_reservations WHERE id = reservation_id AND owner_id = user_id;
  IF NOT FOUND OR balance IS NULL OR amount IS NULL OR amount NOT BETWEEN 0 AND reservation.reserved_credits THEN
    RETURN jsonb_build_object('success', false);
  END IF;
  IF reservation.billed_credits IS NOT NULL THEN
    RETURN jsonb_build_object('success', reservation.billed_credits = amount, 'remainingCredits', balance);
  END IF;

  IF amount > 0 THEN
    IF reservation.expires_at <= now() OR balance < amount THEN RETURN jsonb_build_object('success', false); END IF;
    UPDATE profiles SET credits = credits - amount WHERE id = user_id RETURNING credits INTO balance;
  END IF;
  UPDATE image_credit_reservations SET billed_credits = amount WHERE id = reservation_id;
  RETURN jsonb_build_object('success', true, 'remainingCredits', balance);
END;
$$;

DROP FUNCTION public.complete_remix_work(uuid,uuid,bigint,text,text,text,text,integer);
CREATE FUNCTION public.complete_remix_work(
  work_id uuid, user_id uuid, source_id bigint, work_title text, work_prompt text,
  ratio text, path text, credit_reservation uuid, cost integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE settlement jsonb := jsonb_build_object('success', true);
BEGIN
  IF credit_reservation IS NOT NULL AND cost > 0 THEN
    settlement := settle_image_credits(credit_reservation, user_id, cost);
    IF NOT (settlement->>'success')::boolean THEN RETURN settlement; END IF;
  ELSIF credit_reservation IS NOT NULL OR cost IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'Invalid remix settlement';
  END IF;

  INSERT INTO remix_works(id,owner_id,template_id,title,prompt,aspect_ratio,object_path)
  VALUES(work_id,user_id,source_id,work_title,work_prompt,ratio,path)
  ON CONFLICT (id) DO NOTHING;
  RETURN settlement;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_image_credits(uuid,uuid,integer), public.settle_image_credits(uuid,uuid,integer),
  public.complete_remix_work(uuid,uuid,bigint,text,text,text,text,uuid,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_image_credits(uuid,uuid,integer), public.settle_image_credits(uuid,uuid,integer),
  public.complete_remix_work(uuid,uuid,bigint,text,text,text,text,uuid,integer) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
