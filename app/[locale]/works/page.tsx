import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import PublishRemixWork from '@/components/PublishRemixWork';
import { createClient } from '@/utils/supabase/server';

export default async function WorksPage({ params }: { params: { locale: string } }) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) notFound();
  const [{ data: works, error }, t] = await Promise.all([
    client.from('remix_works').select('id,title,published_template_id').eq('owner_id', user.id)
      .order('created_at', { ascending: false }).limit(60),
    getTranslations('remix'),
  ]);
  return (
    <main className="min-h-screen bg-neutral-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href={'/' + params.locale} prefetch={true} className="text-sm text-neutral-400 hover:text-white">{t('backGallery')}</Link>
        <h1 className="my-5 text-3xl font-semibold">{t('works')}</h1>
        {error && <p role="alert" className="text-sm text-red-300">{t('generationFailed')}</p>}
        {!error && !works?.length && <p className="text-neutral-400">{t('emptyWorks')}</p>}
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {works?.map(work => (
            <li key={work.id} className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
              <img src={'/api/remix-works/' + work.id} alt={work.title} loading="lazy" className="aspect-[4/3] w-full bg-neutral-950 object-contain" />
              <div className="space-y-3 p-4">
                <h2 className="font-medium">{work.title}</h2>
                <a href={'/api/remix-works/' + work.id} download className="block text-sm text-yellow-200 underline">{t('download')}</a>
                {work.published_template_id ? <span className="text-sm text-neutral-400">{t('submitted')}</span> : <PublishRemixWork id={work.id} />}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
