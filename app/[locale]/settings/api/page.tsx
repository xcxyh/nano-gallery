import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ArrowLeft } from 'lucide-react';
import PersonalImageConnection from '@/components/PersonalImageConnection';
import { listPersonalImageProviders } from '@/utils/personal-image-keys';
import { createClient } from '@/utils/supabase/server';

export default async function PersonalAPIPage({ params: { locale } }: { params: { locale: string } }) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) notFound();

  const [t, providers] = await Promise.all([
    getTranslations('personalApi'),
    listPersonalImageProviders(user.id).catch(() => null),
  ]);

  return (
    <main className="min-h-screen bg-[#0c0c0c] text-neutral-100">
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-7 sm:px-8 sm:pt-10">
        <Link href={'/' + locale} prefetch={true} className="inline-flex items-center gap-2 rounded text-sm text-neutral-400 hover:text-white focus-visible:outline focus-visible:outline-yellow-400">
          <ArrowLeft size={16} />{t('back')}
        </Link>
        <h1 className="mt-5 text-3xl font-semibold tracking-tight sm:text-4xl">{t('title')}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-400">{t('description')}</p>
        {providers ? (
          <div className="mt-7 grid gap-4 md:grid-cols-2">
            <PersonalImageConnection provider="google" configured={providers.includes('google')} />
            <PersonalImageConnection provider="openai" configured={providers.includes('openai')} />
          </div>
        ) : <p role="alert" className="mt-7 text-sm text-red-300">{t('unavailable')}</p>}
      </div>
    </main>
  );
}
