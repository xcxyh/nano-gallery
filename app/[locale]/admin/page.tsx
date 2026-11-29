import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ArrowLeft, Images, KeyRound, Search } from 'lucide-react';
import { AdminImageConnection, AdminModeration } from '@/components/AdminControls';
import GalleryImage from '@/components/GalleryImage';
import { isGalleryAdmin } from '@/utils/admin';
import { getImageSettings, listDefaultSiteImageProviders } from '@/utils/image-settings';
import { IMAGE_MODELS, IMAGE_PROVIDERS } from '@/utils/image-options';
import { supabaseAdmin } from '@/utils/supabase/admin';

const views = ['all', 'pending', 'published', 'private', 'rejected'] as const;
const pageSize = 24;

type Props = {
  params: { locale: string };
  searchParams: { section?: string; view?: string; page?: string; q?: string };
};

export default async function AdminPage({ params: { locale }, searchParams }: Props) {
  if (!await isGalleryAdmin()) notFound();
  const t = await getTranslations('admin');
  const remix = await getTranslations('remix');
  const home = '/' + locale;
  const base = home + '/admin';
  const showApi = searchParams.section === 'api';
  const view = views.find(choice => choice === searchParams.view) ?? 'all';
  const search = typeof searchParams.q === 'string' ? searchParams.q.trim().slice(0, 100) : '';
  const page = Math.min(10_000, Math.max(1, Number.parseInt(searchParams.page ?? '1', 10) || 1));

  function templatesHref(filter: string, targetPage = 1) {
    const query = new URLSearchParams({ view: filter });
    if (search) query.set('q', search);
    if (targetPage > 1) query.set('page', String(targetPage));
    return base + '?' + query.toString();
  }

  async function templateList() {
    let query = supabaseAdmin.from('templates')
      .select('id,title,author,image_url,status,is_published', { count: 'exact' });
    if (view === 'pending' || view === 'rejected') query = query.eq('status', view);
    if (view === 'published' || view === 'private') query = query.eq('status', 'approved').eq('is_published', view === 'published');
    if (search) query = query.ilike('title', '%' + search + '%');

    const { data, error, count } = await query.order('id', { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1);
    if (error) return <p role="alert" className="text-sm text-red-300">{t('error')}</p>;
    return (
      <>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label={t('filter')} className="flex flex-wrap items-center gap-2">
            {views.map(filter => (
              <Link key={filter} href={templatesHref(filter)} aria-current={view === filter ? 'page' : undefined}
                className={'rounded-lg border px-3 py-2 text-sm transition-colors ' + (view === filter ? 'border-yellow-400/40 bg-yellow-400/10 text-yellow-200' : 'border-neutral-800 text-neutral-400 hover:text-white')}>
                {t(filter)}
              </Link>
            ))}
          </nav>
          <form className="flex w-full max-w-xs items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-900 px-3" action={base}>
            <input type="hidden" name="view" value={view} />
            <Search size={15} aria-hidden="true" className="text-neutral-400" />
            <input name="q" maxLength={100} defaultValue={search} aria-label={t('searchTitle')} placeholder={t('searchTitle')}
              className="h-10 w-full bg-transparent text-sm text-white placeholder:text-neutral-500 focus:outline-none" />
          </form>
        </div>
        <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/40">
          <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-3 text-sm text-neutral-400">
            <h2>{t('templates')}</h2>
            <span>{t('resultCount', { count: count ?? 0 })}</span>
          </div>
          {data?.length ? (
            <ul className="divide-y divide-neutral-800">
              {data.map(template => {
                const published = template.is_published === true;
                const status = template.status === 'approved' ? (published ? 'published' : 'private') : template.status;
                return (
                  <li key={template.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
                    <div className="flex min-w-0 items-center gap-3">
                      {template.image_url ? (
                        <GalleryImage src={template.image_url} alt="" width={56} height={48} className="h-12 w-14 shrink-0 rounded-md border border-neutral-800 bg-neutral-950 object-cover" />
                      ) : (
                        <span className="grid h-12 w-14 shrink-0 place-items-center rounded-md bg-neutral-800 text-neutral-500"><Images size={18} /></span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-medium" title={template.title}>{template.title}</p>
                        <p className="truncate text-xs text-neutral-400">{template.author || t('anonymous')}</p>
                      </div>
                    </div>
                    <span className={'w-fit rounded-md px-2 py-1 text-xs ' + (status === 'published' ? 'bg-emerald-400/10 text-emerald-300' : status === 'pending' ? 'bg-yellow-400/10 text-yellow-200' : 'bg-neutral-800 text-neutral-300')}>
                      {t(views.includes(status) ? status : 'unknown')}
                    </span>
                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      <Link href={base + '/templates/' + template.id + '/remix'} className="rounded-lg border border-neutral-700 px-3 py-2 text-sm hover:text-yellow-300">
                        {remix('configure')}
                      </Link>
                    <AdminModeration key={String(template.id) + String(template.status) + String(published)}
                      id={String(template.id)} status={template.status} published={published} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <p className="px-4 py-10 text-center text-sm text-neutral-400">{t('empty')}</p>}
        </div>
        {((count ?? 0) > pageSize || page > 1) && (
          <nav aria-label={t('pagination')} className="mt-4 flex justify-end gap-4 text-sm text-yellow-200">
            {page > 1 && <Link href={templatesHref(view, page - 1)}>{t('previous')}</Link>}
            {page * pageSize < (count ?? 0) && <Link href={templatesHref(view, page + 1)}>{t('next')}</Link>}
          </nav>
        )}
      </>
    );
  }

  return (
    <main className="min-h-screen bg-[#0c0c0c] text-neutral-100">
      <div className="mx-auto max-w-6xl px-4 pb-12 pt-7 sm:px-8 sm:pt-10">
        <Link href={home} prefetch={true} className="inline-flex items-center gap-2 rounded text-sm text-neutral-400 hover:text-white focus-visible:outline focus-visible:outline-yellow-400">
          <ArrowLeft size={16} />{t('back')}
        </Link>
        <h1 className="mt-5 text-3xl font-semibold tracking-tight sm:text-4xl">{t('title')}</h1>
        <nav aria-label={t('title')} className="mb-6 mt-6 flex gap-2 border-b border-neutral-800">
          <Link href={base} aria-current={!showApi ? 'page' : undefined}
            className={'flex items-center gap-2 border-b-2 px-4 py-3 text-sm ' + (!showApi ? 'border-yellow-400 text-yellow-200' : 'border-transparent text-neutral-400 hover:text-white')}>
            <Images size={16} />{t('templates')}
          </Link>
          <Link href={base + '?section=api'} aria-current={showApi ? 'page' : undefined}
            className={'flex items-center gap-2 border-b-2 px-4 py-3 text-sm ' + (showApi ? 'border-yellow-400 text-yellow-200' : 'border-transparent text-neutral-400 hover:text-white')}>
            <KeyRound size={16} />{t('api')}
          </Link>
        </nav>
        {showApi ? <ImageConnectionPanel /> : await templateList()}
      </div>
    </main>
  );
}

async function ImageConnectionPanel() {
  const [connections, administratorProviders] = await Promise.all([
    Promise.all(IMAGE_PROVIDERS.map(async provider => ({
      provider, settings: await getImageSettings(provider).catch(() => null),
    }))),
    listDefaultSiteImageProviders().catch(() => []),
  ]);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      {connections.map(({ provider, settings }) => <AdminImageConnection key={provider} provider={provider}
        model={settings?.model ?? IMAGE_MODELS[provider][0].id}
        models={settings?.models ?? IMAGE_MODELS[provider].map(option => option.id)}
        enabled={settings?.enabled ?? false} hasOverride={Boolean(settings?.apiKey)}
        hasAdministratorKey={administratorProviders.includes(provider)} hasConfigError={!settings} />)}
    </div>
  );
}
