'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import GeminiKeyLinks from '@/components/GeminiKeyLinks';
import SelectControl from '@/components/SelectControl';
import { IMAGE_MODELS, type ImageProvider } from '@/utils/image-options';
import { moderateTemplate, updateImageConnection } from '@/app/[locale]/admin/actions';

const button = 'min-h-9 rounded-lg border border-neutral-700 px-3 py-1.5 text-sm font-medium text-neutral-100 hover:border-neutral-500 hover:bg-neutral-800 focus-visible:outline focus-visible:outline-yellow-400 disabled:opacity-50';
const field = 'w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-yellow-400';

export function AdminModeration({ id, status, published }: { id: string; status: string; published: boolean }) {
  const t = useTranslations('admin');
  const router = useRouter();
  const [active, setActive] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const operations = status === 'pending' ? ['approve', 'reject'] :
    status === 'approved' ? [published ? 'unpublish' : 'publish'] :
    status === 'rejected' ? ['restore'] : [];

  async function apply(operation: string) {
    setActive(operation);
    setMessage('');
    try {
      const result = await moderateTemplate(id, operation, status, published);
      setMessage(result);
      if (result === 'ok' || result === 'changed') router.refresh();
    } catch {
      setMessage('error');
    } finally {
      setActive(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
      {operations.map(operation => (
        <button type="button" key={operation} onClick={() => apply(operation)} disabled={active !== null}
          className={button + (operation === 'reject' ? ' text-red-300' : '')}>
          {active === operation ? t('working') : t(operation)}
        </button>
      ))}
      {message && <span role="status" className={'w-full text-xs ' + (message === 'ok' ? 'text-emerald-300' : 'text-red-300')}>{t(message)}</span>}
    </div>
  );
}

export function AdminImageConnection({ provider, model, models, enabled, hasOverride, hasAdministratorKey, hasConfigError }: {
  provider: ImageProvider; model: string; models: string[]; enabled: boolean;
  hasOverride: boolean; hasAdministratorKey: boolean; hasConfigError: boolean;
}) {
  const t = useTranslations('admin');
  const personal = useTranslations('personalApi');
  const router = useRouter();
  const keyInput = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState<'test' | 'save' | null>(null);
  const [message, setMessage] = useState('');
  const [useAdministratorKey, setUseAdministratorKey] = useState(false);
  const succeeded = message === 'connectionOk' || message === 'settingsSaved';
  const hasKey = hasOverride || hasAdministratorKey;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const testOnly = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'test';
    const data = new FormData(event.currentTarget);
    setActive(testOnly ? 'test' : 'save');
    setMessage('');
    try {
      const result = await updateImageConnection(provider, data, testOnly);
      setMessage(result);
      if (result === 'settingsSaved') {
        if (keyInput.current) keyInput.current.value = '';
        setUseAdministratorKey(false);
        router.refresh();
      }
    } catch {
      setMessage('error');
    } finally {
      setActive(null);
    }
  }

  return (
    <form onSubmit={submit} className="max-w-2xl rounded-2xl border border-neutral-800 bg-neutral-900/60 p-5 sm:p-7">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 pb-5">
        <h2 className="text-lg font-semibold">{personal(provider)}</h2>
        <span className={'rounded-full border px-3 py-1 text-xs ' + (hasKey ? 'border-emerald-900 text-emerald-300' : 'border-neutral-700 text-neutral-400')}>
          {t(hasOverride ? 'siteKeyOverride' : hasAdministratorKey ? 'siteKeyAdministrator' : 'keyMissing')}
        </span>
      </div>
      {provider === 'google' ? <GeminiKeyLinks /> : (
        <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer"
          className="mb-4 inline-flex text-sm text-yellow-300 hover:underline">{personal('openaiKeyLink')}</a>
      )}
      {hasConfigError && <p role="alert" className="mb-4 text-sm text-red-300">{t('providerConfigError')}</p>}
      <fieldset disabled={active !== null} className="space-y-5">
        <label className="block space-y-2">
          <span className="text-sm text-neutral-300">{t('defaultImageModel')}</span>
          <SelectControl name="model" defaultValue={model} onChange={() => setMessage('')}>
            {IMAGE_MODELS[provider].map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </SelectControl>
        </label>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm text-neutral-300">{t('enabledImageModels')}</legend>
          {IMAGE_MODELS[provider].map(option => <label key={option.id} className="flex items-center gap-2 text-sm text-neutral-200">
            <input type="checkbox" name="models" value={option.id} defaultChecked={models.includes(option.id)} className="accent-yellow-400" />
            {option.label}
          </label>)}
        </fieldset>
        <label className="block space-y-2">
          <span className="text-sm text-neutral-300">{t('siteOverrideKeyLabel')}</span>
          <input ref={keyInput} name="apiKey" type="password" maxLength={256} autoComplete="new-password" disabled={useAdministratorKey}
            placeholder={t(hasOverride ? 'keepKey' : 'administratorKeyPlaceholder')} className={field} />
        </label>
        {(hasOverride || hasConfigError) && <label className="flex items-start gap-2 text-sm text-neutral-200">
          <input type="checkbox" name="useAdministratorKey" checked={useAdministratorKey}
            onChange={event => { setUseAdministratorKey(event.target.checked); setMessage(''); }} className="mt-1 accent-yellow-400" />
          {t('useAdministratorKey')}
        </label>}
        <label className="flex min-h-10 items-center gap-3 text-sm text-neutral-200">
          <input type="checkbox" name="enabled" defaultChecked={enabled} className="h-4 w-4 accent-yellow-400" />
          {t('enableGeneration')}
        </label>
        <div className="flex flex-wrap gap-3">
          <button type="submit" value="save" className="min-h-10 rounded-lg bg-yellow-400 px-4 text-sm font-semibold text-black hover:bg-yellow-300 focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-yellow-400 disabled:opacity-50">
            {active === 'save' ? t('working') : t('saveSettings')}
          </button>
          <button type="submit" value="test" className={button}>{active === 'test' ? t('working') : t('testConnection')}</button>
        </div>
      </fieldset>
      {message && <p role="status" className={'mt-4 text-sm ' + (succeeded ? 'text-emerald-300' : 'text-red-300')}>{t(message)}</p>}
    </form>
  );
}
