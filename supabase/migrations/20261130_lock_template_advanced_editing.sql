BEGIN;

CREATE TABLE IF NOT EXISTS public.gallery_memberships (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  valid_until timestamptz NOT NULL
);
ALTER TABLE public.gallery_memberships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gallery_memberships FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gallery_memberships TO service_role;

REVOKE SELECT ON public.templates FROM PUBLIC, anon, authenticated;
REVOKE SELECT (prompt,reference_image,reference_images,remix_recipe) ON public.templates FROM PUBLIC, anon, authenticated;
GRANT SELECT (id,title,aspect_ratio,image_url,author,owner_id,is_published,status,created_at,remix_subject)
  ON public.templates TO anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.template_reference_at(bigint,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.template_reference_at(bigint,integer) TO service_role;

REVOKE SELECT ON public.remix_works FROM PUBLIC, anon, authenticated;
REVOKE SELECT (prompt) ON public.remix_works FROM PUBLIC, anon, authenticated;
GRANT SELECT (id,owner_id,template_id,title,aspect_ratio,object_path,published_template_id,created_at)
  ON public.remix_works TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
