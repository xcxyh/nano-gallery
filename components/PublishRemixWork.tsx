'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { publishRemixWork } from '@/app/[locale]/works/actions';

export default function PublishRemixWork({ id }: { id: string }) {
  const t = useTranslations('remix');
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function publish() {
    setPending(true);
    setFailed(false);
    try {
      if (await publishRemixWork(id)) router.refresh();
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return confirm ? (
    <div className="w-full space-y-2">
      <p className="text-xs leading-5 text-neutral-300">{t('publishHint')}</p>
      {failed && <p role="alert" className="text-xs text-red-300">{t('publishFailed')}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={publish} className="rounded-md bg-yellow-400 px-3 py-1.5 text-sm text-black disabled:opacity-50">
          {t('confirmPublish')}
        </button>
        <button type="button" disabled={pending} onClick={() => setConfirm(false)} className="text-sm text-neutral-400">{t('cancel')}</button>
      </div>
    </div>
  ) : <button type="button" onClick={() => setConfirm(true)} className="text-sm text-neutral-300 hover:text-yellow-200">{t('publish')}</button>;
}
