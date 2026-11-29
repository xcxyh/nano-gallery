BEGIN;

CREATE OR REPLACE FUNCTION public.template_reference_at(template_id bigint, image_index integer)
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT CASE WHEN cardinality(t.reference_images) > 0 THEN t.reference_images[image_index + 1]
              WHEN image_index = 0 THEN nullif(t.reference_image, '')
         END
  FROM public.templates AS t
  WHERE t.id = template_id AND image_index BETWEEN 0 AND 99999;
$$;

REVOKE ALL ON FUNCTION public.template_reference_at(bigint, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.template_reference_at(bigint, integer) TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';

COMMIT;
