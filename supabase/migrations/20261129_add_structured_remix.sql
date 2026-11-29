BEGIN;

ALTER TABLE public.templates ADD COLUMN IF NOT EXISTS remix_recipe jsonb;
ALTER TABLE public.templates ADD COLUMN IF NOT EXISTS remix_subject text GENERATED ALWAYS AS (
  CASE WHEN remix_recipe->'enabled' = 'true'::jsonb THEN remix_recipe->>'subject' END
) STORED;

INSERT INTO storage.buckets (id, name, public)
VALUES ('remix-works', 'remix-works', false) ON CONFLICT (id) DO NOTHING;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id='remix-works' AND public) THEN
    RAISE EXCEPTION 'Remix works require a private bucket';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.remix_works (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  template_id bigint REFERENCES public.templates(id) ON DELETE SET NULL,
  title text NOT NULL,
  prompt text NOT NULL,
  aspect_ratio text NOT NULL,
  object_path text NOT NULL UNIQUE,
  published_template_id bigint REFERENCES public.templates(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS remix_works_owner_created ON public.remix_works(owner_id,created_at DESC);
ALTER TABLE public.remix_works ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.remix_works FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.remix_works TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.remix_works TO service_role;
CREATE POLICY remix_works_read_own ON public.remix_works FOR SELECT TO authenticated USING (owner_id=auth.uid());

CREATE OR REPLACE FUNCTION public.complete_remix_work(
  work_id uuid, user_id uuid, source_id bigint, work_title text, work_prompt text,
  ratio text, path text, cost integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE remaining integer;
BEGIN
  IF cost IS NULL OR cost NOT BETWEEN 0 AND 1 THEN RAISE EXCEPTION 'Invalid remix cost'; END IF;
  IF cost > 0 THEN
    UPDATE profiles SET credits=credits-cost WHERE id=user_id AND credits>=cost RETURNING credits INTO remaining;
    IF NOT FOUND THEN RETURN jsonb_build_object('success',false); END IF;
  END IF;
  INSERT INTO remix_works(id,owner_id,template_id,title,prompt,aspect_ratio,object_path)
  VALUES(work_id,user_id,source_id,work_title,work_prompt,ratio,path);
  RETURN jsonb_build_object('success',true,'remainingCredits',remaining);
END;
$$;
REVOKE ALL ON FUNCTION public.complete_remix_work(uuid,uuid,bigint,text,text,text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_remix_work(uuid,uuid,bigint,text,text,text,text,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.publish_remix_work(work_id uuid, user_id uuid, cover_url text)
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE work remix_works%ROWTYPE;
DECLARE profile profiles%ROWTYPE;
DECLARE published_id bigint;
BEGIN
  SELECT * INTO work FROM remix_works WHERE id=work_id AND owner_id=user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF work.published_template_id IS NOT NULL THEN RETURN work.published_template_id; END IF;
  SELECT * INTO profile FROM profiles WHERE id=user_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO templates(title,prompt,aspect_ratio,image_url,author,owner_id,is_published,status)
  VALUES(work.title, work.prompt, work.aspect_ratio, cover_url, profile.name, user_id, true,
    CASE WHEN profile.role='admin' THEN 'approved' ELSE 'pending' END)
  RETURNING id INTO published_id;
  UPDATE remix_works SET published_template_id=published_id WHERE id=work_id;
  RETURN published_id;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_remix_work(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.publish_remix_work(uuid,uuid,text) TO service_role;

UPDATE public.templates AS t
SET remix_recipe=jsonb_build_object('enabled',false,'subject',recipes.subject,'instructions',recipes.instructions,
  'useCover',true,'fixedReferences','[]'::jsonb)
FROM (VALUES
  (34,'AI 人物穿搭拆解','person',
   '保留底图的穿搭拆解版式、视角、背景和画幅。更换中心模特为用户提供的人物，使用新人物在上传照片中可见的衣着与配饰。拆解图和标签对应新衣着。画面中的模特与各视图表现同一个新主体。'),
  (45,'阿凡达合影 (Remix)','person',
   '在底图中仅替换与阿凡达人物合影的真人。保持阿凡达角色、影厅背景、海报、自拍角度、人物站位、灯光和画幅。将新真人自然融入原真人的位置，保留新人物五官。'),
  (55,'垂直爆炸图','product',
   '保留底图的垂直爆炸布局、背景、镜头与光线方向。用上传的产品替换原产品，将新产品可辨认的部件或层次沿同一轴线展开。保留新产品的品牌、结构、颜色和材质，部件与新产品相符。')
) AS recipes(id,title,subject,instructions)
WHERE t.id=recipes.id AND t.title=recipes.title AND t.status='approved' AND t.is_published AND t.remix_recipe IS NULL;

NOTIFY pgrst, 'reload schema';
COMMIT;
