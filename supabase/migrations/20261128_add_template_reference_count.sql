BEGIN;

CREATE OR REPLACE FUNCTION public.reference_count(template public.templates)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
AS $$
  SELECT CASE
    WHEN cardinality(template.reference_images) > 0 THEN cardinality(template.reference_images)
    WHEN nullif(template.reference_image, '') IS NOT NULL THEN 1
    ELSE 0
  END
$$;

REVOKE ALL ON FUNCTION public.reference_count(public.templates) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reference_count(public.templates) TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';

COMMIT;
