import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { membershipPreviewStats } from '../actions';
import { MEMBERSHIP_PLANS } from '@/utils/subscription-preview';

export const dynamic = 'force-dynamic';

export default async function MembershipInsights({ params }: { params: { locale: string } }) {
  const [counts, t] = await Promise.all([membershipPreviewStats(), getTranslations('membership')]);
  if (!counts) notFound();

  return (
    <main className="min-h-screen bg-[#0b0b0b] px-5 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link href={'/' + params.locale + '/membership'} className="text-sm text-yellow-200 hover:underline">{t('backToPreview')}</Link>
        <h1 className="mt-5 text-3xl font-semibold">{t('stats')}</h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-neutral-400">{t(process.env.NODE_ENV === 'development' ? 'localStatsHint' : 'liveStatsHint')}</p>
        <dl className="mt-7 grid gap-4 sm:grid-cols-2">
          {(['view', 'plan_click'] as const).map(event => (
            <div key={event} className="rounded-xl border border-neutral-800 bg-neutral-900 px-5 py-5">
              <dt className="text-sm text-neutral-300">{t(event)}</dt>
              <dd className="mt-2 text-4xl font-semibold text-yellow-200">{counts.totals[event]}</dd>
            </div>
          ))}
        </dl>
        <h2 className="mb-3 mt-8 text-lg font-semibold">{t('byPlan')}</h2>
        <div className="overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-900 text-neutral-300">
              <tr>{['plan','billing','price','plan_click'].map(key => <th key={key} scope="col" className="px-3 py-3 sm:px-4">{t(key)}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {MEMBERSHIP_PLANS.flatMap(plan => (['month', 'year'] as const).map(cycle => {
                const row = counts.plans.find(item => item.plan === plan.id && item.cycle === cycle);
                return <tr key={plan.id + cycle}>
                  <th scope="row" className="whitespace-nowrap px-3 py-3 font-medium sm:px-4">{t(plan.id)}</th>
                  <td className="px-3 py-3 sm:px-4">{t(cycle)}</td>
                  <td className="whitespace-nowrap px-3 py-3 sm:px-4">{t('currency')}{plan[cycle]}</td>
                  <td className="px-3 py-3 tabular-nums sm:px-4">{row?.clicks ?? 0}</td>
                </tr>;
              }))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
