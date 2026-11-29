BEGIN;
CREATE TABLE IF NOT EXISTS public.subscription_preview_events (
  experiment text NOT NULL,
  subject_id text NOT NULL,
  event text NOT NULL CHECK (event IN ('view','plan_click','intent_confirm')),
  source text NOT NULL CHECK (source IN ('gallery','credits','remix','direct')),
  plan_id text NOT NULL,
  billing_cycle text NOT NULL,
  displayed_price integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (experiment, subject_id, event, plan_id, billing_cycle),
  CHECK (
    (event = 'view' AND plan_id = '-' AND billing_cycle = '-' AND displayed_price IS NULL) OR
    (event <> 'view' AND plan_id <> '-' AND billing_cycle IN ('month','year') AND displayed_price > 0)
  )
);
ALTER TABLE public.subscription_preview_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_preview_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.subscription_preview_events TO service_role;

CREATE OR REPLACE FUNCTION public.subscription_preview_stats(release_id text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
  WITH events AS (
    SELECT subject_id,event,plan_id,billing_cycle
    FROM subscription_preview_events WHERE experiment=release_id
  ), plans AS (
    SELECT plan_id AS plan, billing_cycle AS cycle,
      count(DISTINCT subject_id) FILTER (WHERE event='plan_click') AS clicks,
      count(DISTINCT subject_id) FILTER (WHERE event='intent_confirm') AS intents
    FROM events WHERE plan_id <> '-' GROUP BY plan_id,billing_cycle
  )
  SELECT jsonb_build_object(
    'totals', jsonb_build_object(
      'view',count(DISTINCT subject_id) FILTER(WHERE event='view'),
      'plan_click',count(DISTINCT subject_id) FILTER(WHERE event='plan_click'),
      'intent_confirm',count(DISTINCT subject_id) FILTER(WHERE event='intent_confirm')
    ),
    'plans',coalesce((SELECT jsonb_agg(to_jsonb(plans)) FROM plans),'[]'::jsonb)
  ) FROM events;
$$;
REVOKE ALL ON FUNCTION public.subscription_preview_stats(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.subscription_preview_stats(text) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
