'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, ImagePlus, RefreshCw, Sparkles, X } from 'lucide-react';
import { generateRemixAction } from '@/app/actions';
import GalleryImage from '@/components/GalleryImage';
import type { TemplateSummary } from '@/types';
import type { ImageProvider, ImageSource } from '@/utils/image-options';

export default function RemixModal({ template, providers, loggedIn, onClose, onLogin, onAdvanced, onCredits }: {
  template: TemplateSummary;
  providers: ImageProvider[];
  loggedIn: boolean;
  onClose: () => void;
  onLogin?: () => void;
  onAdvanced?: () => void;
  onCredits?: (credits: number) => void;
}) {
  const locale = useLocale();
  const t = useTranslations('remix');
  const api = useTranslations('personalApi');
  const errors = useTranslations('imageErrors');
  const subject = template.remixSubject ?? 'person';
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [source, setSource] = useState<ImageSource>(providers[0] ?? 'site');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const previous = document.activeElement;
    closeButton.current?.focus();
    return () => { if (previous instanceof HTMLElement) previous.focus(); };
  }, []);

  function upload(next?: File) {
    if (!next) return;
    if (!/^image\/(jpeg|png|webp)$/.test(next.type) || next.size > 8 * 1024 * 1024 || next.size === 0) {
      setError(errors('invalidSubject'));
      return;
    }
    setResult('');
    setError('');
    setFile(next);
  }

  async function generate() {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.set('subject', file);
      const outcome = await generateRemixAction(template.id, form, source);
      const url = outcome.images?.[0]?.url;
      if (!outcome.success || !url) {
        setError(outcome.errorCode ? errors(outcome.errorCode) : errors('generationFailed'));
        return;
      }
      if (typeof outcome.remainingCredits === 'number') onCredits?.(outcome.remainingCredits);
      setResult(url);
    } catch {
      setError(errors('generationFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/80 px-3 py-4 backdrop-blur-sm sm:px-6"
      onKeyDown={event => { if (event.key === 'Escape' && !busy) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="remix-title"
        className="max-h-full w-full max-w-4xl overflow-y-auto rounded-2xl border border-neutral-800 bg-neutral-950 text-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-neutral-800 px-5 py-4 sm:px-7">
          <div>
            <p className="mb-1 text-sm font-medium text-yellow-300">{t('try')}</p>
            <h2 id="remix-title" className="text-xl font-semibold sm:text-2xl">{template.title}</h2>
          </div>
          <button ref={closeButton} type="button" disabled={busy} onClick={onClose} aria-label={t('close')}
            className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-800 hover:text-white disabled:opacity-40">
            <X size={20} />
          </button>
        </header>
        <div className="grid sm:grid-cols-[1.05fr_1fr]">
          <div className="bg-[#121212] px-5 pb-4 pt-4 sm:border-r sm:border-neutral-800 sm:px-7">
            <p className="mb-3 text-sm text-neutral-300">{t(result ? 'result' : 'original')}</p>
            <div className="relative max-h-[33vh] overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900 sm:max-h-[56vh]">
              {result ? <img src={result} alt={t('result')} className="h-full max-h-[56vh] w-full object-contain" />
                : template.imageUrl && <GalleryImage src={template.imageUrl} alt={template.title} width={640} height={640}
                    sizes="(max-width: 640px) 100vw, 45vw" className="h-auto max-h-[42vh] w-full object-contain sm:max-h-[56vh]" priority />}
            </div>
            {result && <a href={result} download className="mt-3 inline-block text-sm text-yellow-200 underline">{t('download')}</a>}
          </div>
          <div className="space-y-4 px-5 py-4 sm:px-7">
            <p className="text-sm leading-6 text-neutral-300">{t('replaceHint', { subject: t(subject) })}</p>
            {loggedIn ? (
              <>
                <label className="flex min-h-24 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-neutral-700 p-3.5 hover:border-yellow-300 focus-within:border-yellow-300">
                  {file && preview ? <img src={preview} alt={t('subjectPreview')} className="h-14 w-14 shrink-0 rounded-md object-cover" />
                    : <ImagePlus size={23} className="shrink-0 text-yellow-300" />}
                  <span className="min-w-0">
                    <span className="block font-medium">{t(file ? 'replaceFile' : 'upload', { subject: t(subject) })}</span>
                    <span className="mt-1 block truncate text-xs text-neutral-400">{file?.name || t('fileHint')}</span>
                  </span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
                    onChange={event => { upload(event.target.files?.[0]); event.target.value = ''; }} className="sr-only" />
                </label>
                <label className="block space-y-1.5 text-sm">
                  <span className="text-neutral-300">{api('apiSource')}</span>
                  <select value={source} disabled={busy} onChange={event => setSource(event.target.value as ImageSource)}
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-900 p-2.5 text-white">
                    <option value="site">{api('site')}</option>
                    {providers.map(provider => <option key={provider} value={provider}>{api(provider)}</option>)}
                  </select>
                </label>
                <p className="text-xs text-neutral-400">{source === 'site' ? t('siteBilling') : api('personalBilling')}</p>
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
                <button type="button" disabled={!file || busy} onClick={generate}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-4 py-3 font-semibold text-neutral-950 hover:bg-yellow-300 disabled:opacity-45">
                  {busy ? <RefreshCw size={16} className="animate-spin" /> : <Sparkles size={16} />}
                  {t(busy ? 'generating' : result ? 'regenerate' : 'generate')}
                </button>
                {result && <Link href={'/' + locale + '/works'} className="inline-flex items-center gap-1.5 text-sm text-yellow-200">
                  {t('saved')} <ArrowRight size={15} />
                </Link>}
              </>
            ) : <button type="button" onClick={onLogin} className="w-full rounded-xl bg-yellow-400 px-4 py-3 font-semibold text-black">{t('login')}</button>}
            {onAdvanced && <button type="button" disabled={busy} onClick={onAdvanced}
              className="block text-sm text-neutral-400 underline-offset-4 hover:text-white hover:underline">{t('advanced')}</button>}
          </div>
        </div>
      </section>
    </div>
  );
}
