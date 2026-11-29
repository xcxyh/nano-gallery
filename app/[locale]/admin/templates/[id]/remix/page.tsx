import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import AdminRemixEditor from '@/components/AdminRemixEditor';
import { isGalleryAdmin } from '@/utils/admin';
import { TEMPLATE_SUMMARY_FIELDS, toTemplateSummary } from '@/utils/gallery-templates';
import { galleryMediaSource } from '@/utils/gallery-media';
import { listPersonalImageProviders } from '@/utils/personal-image-keys';
import { readRemixRecipe } from '@/utils/remix-recipe';
import { supabaseAdmin } from '@/utils/supabase/admin';
import { createClient } from '@/utils/supabase/server';
import { listSiteImageOptions } from '@/utils/image-settings';

export default async function RemixAdminPage({ params }: { params: { locale: string; id: string } }) {
  if (!/^[1-9]\d{0,18}$/.test(params.id) || !await isGalleryAdmin()) notFound();
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) notFound();
  const [{ data }, providers, t, siteOptions] = await Promise.all([
    supabaseAdmin.from('templates').select(`${TEMPLATE_SUMMARY_FIELDS},reference_count,remix_recipe` as const).eq('id', params.id).maybeSingle(),
    listPersonalImageProviders(user.id).catch(() => []),
    getTranslations('remix'),
    listSiteImageOptions(),
  ]);
  if (!data) notFound();
  return (
    <main className="min-h-screen bg-neutral-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link href={'/' + params.locale + '/admin'} className="text-sm text-neutral-400 hover:text-white">{t('backAdmin')}</Link>
        <h1 className="mt-4 text-3xl font-semibold">{t('configure')}</h1>
        <p className="mt-2 text-neutral-300">{data.title}</p>
        <AdminRemixEditor template={toTemplateSummary(data)} recipe={readRemixRecipe(data.remix_recipe)}
          providers={providers} siteOptions={siteOptions} coverAvailable={Boolean(data.image_url && galleryMediaSource(data.image_url))} />
      </div>
    </main>
  );
}
