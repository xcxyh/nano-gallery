import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ArrowLeft } from 'lucide-react';
import MembershipPreview from '@/components/MembershipPreview';
import { loadMembershipPreviewAccess } from './actions';
import { previewSource } from '@/utils/subscription-preview';
import { CREDITS_PER_YUAN } from '@/utils/image-credits';

export default async function MembershipPage({ params, searchParams }: { params: { locale: string }; searchParams: { from?: string } }) {
  const [t, access] = await Promise.all([getTranslations('membership'), loadMembershipPreviewAccess()]);

  return (
    <main className="min-h-screen bg-[#0a0a0a] px-4 pb-14 pt-5 text-white sm:px-8">
      <div className="mx-auto max-w-7xl">
        <nav className="border-b border-neutral-800 pb-5">
          <Link href={'/' + params.locale} className="inline-flex items-center gap-2 text-sm text-neutral-300 hover:text-white">
            <ArrowLeft size={17} />{t('back')}
          </Link>
        </nav>
        <header className="mx-auto mb-6 mt-8 max-w-xl text-center sm:mb-8 sm:mt-11">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">{t('title')}</h1>
          <p className="mt-3 text-sm leading-relaxed text-neutral-400 sm:text-base">{t('description', { credits: CREDITS_PER_YUAN })}</p>
        </header>
        <MembershipPreview source={previewSource(searchParams.from)} canRespond={access.canRespond} />
      </div>
    </main>
  );
}
