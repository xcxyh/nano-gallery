BEGIN;

ALTER TABLE public.templates ADD COLUMN remix_requires_subject boolean NOT NULL DEFAULT false;

ALTER TABLE public.templates ADD COLUMN remix_input text GENERATED ALWAYS AS (
  CASE
    WHEN remix_recipe->'enabled' = 'true'::jsonb
      OR cardinality(array_remove(array_remove(reference_images, NULL::text), '')) > 0
      OR nullif(reference_image, '') IS NOT NULL
    THEN 'image'
    ELSE 'text'
  END
) STORED;

-- These existing briefs depend on the user's likeness or an existing scene.
UPDATE public.templates AS t SET remix_requires_subject = true
FROM (VALUES
  (7, 'ZooTopia Image'),
  (12, '涂鸦风格人像'),
  (15, 'Miki Kim with image'),
  (17, 'GTR with me'),
  (19, '证件照'),
  (21, '电影印样（Contact Sheet）'),
  (23, 'test'),
  (27, 'PPT 演讲抓拍图'),
  (43, '电影合影'),
  (45, '阿凡达合影 (Remix)'),
  (47, '阿凡达合影 (Remix)'),
  (49, '阿凡达合影 (Remix) (Remix)'),
  (53, '卡通人物合影')
) AS required(id, title)
WHERE t.id = required.id AND t.title = required.title AND t.is_published AND t.status = 'approved';

GRANT SELECT (remix_input, remix_requires_subject) ON public.templates TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
