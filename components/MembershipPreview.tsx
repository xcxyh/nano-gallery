'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowUpRight, Check, CheckCircle2, Crown, Layers3, Lock } from 'lucide-react';
import { MEMBERSHIP_PLANS, type BillingCycle, type PlanSelection, type PreviewSource } from '@/utils/subscription-preview';
import { DEFAULT_USER_CREDITS, IMAGE_CREDITS, STANDARD_IMAGE_CREDITS } from '@/utils/image-credits';
import { recordMembershipPreview } from '@/app/[locale]/membership/actions';

const comparePlans = [{ id: 'free', credits: DEFAULT_USER_CREDITS } as const, ...MEMBERSHIP_PLANS];
const planAction = 'flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-yellow-400';

export default function MembershipPreview({ source, canRespond }: { source: PreviewSource; canRespond: boolean }) {
  const t = useTranslations('membership');
  const locale = useLocale();
  const [cycle, setCycle] = useState<BillingCycle>('month');
  const [selection, setSelection] = useState<PlanSelection | null>(null);
  const [ready, setReady] = useState(!canRespond);
  const [registration, setRegistration] = useState<'idle' | 'pending' | 'recorded' | 'failed'>('idle');
  const visitor = useRef('');
  const request = useRef(0);
  const closeButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const selectedPlan = MEMBERSHIP_PLANS.find(plan => plan.id === selection?.planId);

  useEffect(() => {
    if (!canRespond) return;
    visitor.current = crypto.randomUUID();
    try {
      const key = 'nano-gallery-membership-preview-visitor';
      visitor.current = sessionStorage.getItem(key) || visitor.current;
      sessionStorage.setItem(key, visitor.current);
    } catch {
      // Use the in-memory identifier if browser storage is disabled.
    }
    void recordMembershipPreview('view', source, visitor.current).catch(() => false);
    setReady(true);
  }, [canRespond, source]);

  useEffect(() => {
    if (selection) closeButton.current?.focus();
    return () => { if (selection) opener.current?.focus(); };
  }, [selection]);

  function open(option: PlanSelection, button: HTMLButtonElement) {
    const current = ++request.current;
    opener.current = button;
    setSelection(option);
    setRegistration(canRespond ? 'pending' : 'idle');
    if (!canRespond) return;
    void recordMembershipPreview('plan_click', source, visitor.current, option).catch(() => false).then(recorded => {
      if (request.current === current) setRegistration(recorded ? 'recorded' : 'failed');
    });
  }

  function close() {
    request.current++;
    setSelection(null);
  }

  return (
    <>
      <div role="group" aria-label={t('billing')} className="mx-auto mb-8 flex w-fit rounded-full border border-neutral-800 bg-neutral-900 p-1">
        {(['month', 'year'] as const).map(term => (
          <button key={term} type="button" aria-pressed={cycle === term} onClick={() => setCycle(term)}
            className={'rounded-full px-5 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-yellow-400 ' +
              (cycle === term ? 'bg-yellow-400 text-neutral-950' : 'text-neutral-400 hover:text-white')}>
            {t(term)}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {comparePlans.map(plan => {
          const free = plan.id === 'free';
          const featured = plan.id === 'creator';
          return (
            <article key={plan.id} aria-label={t(plan.id)}
              className={'flex flex-col rounded-2xl border p-5 sm:p-6 xl:p-5 2xl:p-6 ' +
                (featured ? 'border-yellow-500/45 bg-[#19170f]' : 'border-neutral-800 bg-[#151515]')}>
              <header className="mb-6">
                <h2 className="text-2xl font-semibold tracking-tight text-white">{t(plan.id)}</h2>
                <p className="mt-2 text-sm text-neutral-400">{t(plan.id + 'Use')}</p>
              </header>
              <p className="flex items-baseline gap-1.5">
                <span className="text-lg text-neutral-300">{t('currency')}</span>
                <span className="text-5xl font-semibold tabular-nums tracking-tight text-white">{free ? 0 : plan[cycle]}</span>
                {!free && <span className="text-sm text-neutral-400">{t(cycle === 'year' ? 'yearly' : 'monthly')}</span>}
              </p>
              <p className="mb-6 mt-2 text-sm text-neutral-400">
                {free ? t('freeBilling') : cycle === 'year' ? t('equivalent', { price: (plan.year / 12).toFixed(2) }) : t('monthlyBilling')}
              </p>
              <div className="mb-5 flex items-center gap-3 rounded-xl bg-black/25 px-4 py-4">
                <Layers3 size={21} className="shrink-0 text-yellow-300" aria-hidden="true" />
                <div>
                  <p className="text-xs text-neutral-400">{t(free ? 'freeCredits' : 'monthlyCredits')}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-white">{plan.credits} <span className="text-sm font-normal text-neutral-400">{t('creditUnit')}</span></p>
                  <p className="mt-1 text-xs text-neutral-400">{t('standardImageCount', { count: Math.floor(plan.credits / STANDARD_IMAGE_CREDITS) })}</p>
                </div>
              </div>
              {free ? (
                <Link href={'/' + locale} className={planAction + ' border border-neutral-700 text-neutral-200 hover:border-neutral-400'}>
                  {t('freeCta')} <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              ) : (
                <button type="button" disabled={!ready} onClick={event => open({ planId: plan.id, cycle }, event.currentTarget)}
                  className={planAction + ' disabled:opacity-60 ' +
                    (featured ? 'bg-yellow-400 text-black hover:bg-yellow-300' : 'bg-neutral-100 text-black hover:bg-white')}>
                  {t('subscribe')} <ArrowUpRight size={16} aria-hidden="true" />
                </button>
              )}
              <ul className="mt-6 space-y-3 border-t border-neutral-800 pt-5 text-sm leading-6 text-neutral-300">
                <li className="flex gap-2"><Check size={16} className="mt-1 shrink-0 text-yellow-300" aria-hidden="true" />{t('generationIncluded')}</li>
                <li className="flex gap-2"><Check size={16} className="mt-1 shrink-0 text-yellow-300" aria-hidden="true" />{t('remixIncluded')}</li>
                {free ? (
                  <li className="flex gap-2 text-neutral-400"><Lock size={16} className="mt-1 shrink-0" aria-hidden="true" />{t('originalsLocked')}</li>
                ) : (
                  <li className="flex gap-2 font-medium text-yellow-200"><Crown size={16} className="mt-1 shrink-0" aria-hidden="true" />{t('originalsIncluded')}</li>
                )}
              </ul>
            </article>
          );
        })}
      </div>
      <p className="mt-5 text-center text-sm text-neutral-400">
        {t('creditExample', { standard: STANDARD_IMAGE_CREDITS, ultra: IMAGE_CREDITS['4K'] })}
      </p>

      {selection && selectedPlan && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4 backdrop-blur-sm"
          onKeyDown={event => {
            if (event.key === 'Escape') close();
            if (event.key === 'Tab') event.preventDefault();
          }}>
          <section role="dialog" aria-modal="true" aria-labelledby="membership-dialog-title"
            className="w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-950 p-5 text-white shadow-2xl sm:p-6">
            <h2 id="membership-dialog-title" className="mb-3 text-xl font-semibold">{t('unavailable')}</h2>
            <p className="text-sm leading-6 text-neutral-300">{t('selectedPlan', {
              plan: t(selectedPlan.id), price: selectedPlan[selection.cycle],
              term: t(selection.cycle === 'year' ? 'year' : 'month'),
            })}</p>
            <p className="mt-2 text-sm leading-6 text-neutral-400">{t('unavailableHint')}</p>
            <div role="status" className="mt-3 min-h-6 text-sm">
              {registration === 'pending' && <p className="text-neutral-400">{t('saving')}</p>}
              {registration === 'recorded' && <p className="flex items-center gap-2 text-emerald-200">
                <CheckCircle2 size={18} aria-hidden="true" />{t('confirmed')}
              </p>}
              {registration === 'failed' && <p className="text-red-300">{t('recordError')}</p>}
            </div>
            <button ref={closeButton} type="button" onClick={close}
              className="mt-4 w-full rounded-xl bg-yellow-400 px-4 py-3 text-sm font-semibold text-black hover:bg-yellow-300">
              {t('dismiss')}
            </button>
          </section>
        </div>
      )}
    </>
  );
}
