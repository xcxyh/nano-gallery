'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import GeminiKeyLinks from '@/components/GeminiKeyLinks';
import { managePersonalImageKey } from '@/app/[locale]/settings/api/actions';
import { IMAGE_MODELS, type ImageProvider } from '@/utils/image-options';
import SelectControl from '@/components/SelectControl';

const control = 'min-h-10 rounded-lg border border-neutral-700 px-3 text-sm font-medium hover:border-neutral-500 hover:bg-neutral-800 focus-visible:outline focus-visible:outline-yellow-400 disabled:opacity-50';

export default function PersonalImageConnection({ provider, configured }: {
  provider: ImageProvider;
  configured: boolean;
}) {
  const t = useTranslations('personalApi');
  const errors = useTranslations('admin');
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState('');
  const [status, setStatus] = useState('');
  const success = status === 'saved' || status === 'removed' || status === 'connectionOk';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const operation = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ?? 'save';
    const form = operation === 'remove' ? new FormData() : new FormData(event.currentTarget);
    setPending(operation);
    setStatus('');
    try {
      const result = await managePersonalImageKey(provider, operation, form);
      setStatus(result);
      if (result === 'saved' || result === 'removed') {
        if (input.current) input.current.value = '';
        router.refresh();
      }
    } catch {
      setStatus('error');
    } finally {
      setPending('');
    }
  }

  return (
    <form onSubmit={submit} aria-label={t(provider)} className="rounded-2xl border border-neutral-800 bg-neutral-900/60 p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t(provider)}</h2>
        </div>
        <span className={'rounded-full border px-2.5 py-1 text-xs ' + (configured ? 'border-emerald-900 text-emerald-300' : 'border-neutral-700 text-neutral-400')}>
          {t(configured ? 'configured' : 'unconfigured')}
        </span>
      </div>
      {provider === 'google' ? <GeminiKeyLinks /> : (
        <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer"
          className="mb-4 inline-flex text-sm text-yellow-300 underline-offset-4 hover:underline">{t('openaiKeyLink')}</a>
      )}
      <fieldset disabled={Boolean(pending)} className="space-y-4">
        <label className="block space-y-1.5 text-sm text-neutral-300">
          <span>{t('testImageModel')}</span>
          <SelectControl name="model" defaultValue={IMAGE_MODELS[provider][0].id} onChange={() => setStatus('')}>
            {IMAGE_MODELS[provider].map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </SelectControl>
        </label>
        <label className="block space-y-2 text-sm text-neutral-300">
          <span>{t('key')}</span>
          <input ref={input} name="apiKey" type="password" maxLength={256} autoComplete="new-password"
            placeholder={t(configured ? 'replaceKey' : 'enterKey')}
            className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:border-yellow-400 focus:outline-none" />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" value="save" className="min-h-10 rounded-lg bg-yellow-400 px-4 text-sm font-semibold text-black hover:bg-yellow-300 focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-yellow-400 disabled:opacity-50">
            {pending === 'save' ? t('working') : t('save')}
          </button>
          <button type="submit" value="test" className={control}>{pending === 'test' ? t('working') : t('test')}</button>
          {configured && <button type="submit" value="remove" className={control + ' text-red-300'}>{pending === 'remove' ? t('working') : t('remove')}</button>}
        </div>
      </fieldset>
      {status && <p role="status" className={'mt-4 text-sm ' + (success ? 'text-emerald-300' : 'text-red-300')}>
        {success || status === 'signIn' ? t(status) : errors(status)}
      </p>}
    </form>
  );
}
