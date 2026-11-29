BEGIN;

CREATE TABLE IF NOT EXISTS public.personal_image_keys (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google', 'openai')),
  encrypted_key text NOT NULL,
  PRIMARY KEY (user_id, provider)
);

ALTER TABLE public.personal_image_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.personal_image_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_image_keys TO service_role;
NOTIFY pgrst, 'reload schema';

COMMIT;
