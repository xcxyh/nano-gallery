'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, Crown, ImagePlus, RefreshCw, Sparkles, X } from 'lucide-react';
import { generateRemixAction } from '@/app/actions';
import GalleryImage from '@/components/GalleryImage';
import SelectControl from '@/components/SelectControl';
import type { GenerationConfig, TemplateSummary } from '@/types';
import { IMAGE_ASPECT_RATIOS, IMAGE_SIZES, type ImageProvider, type ImageSource } from '@/utils/image-options';
import { IMAGE_CREDITS } from '@/utils/image-credits';
import { openAIImageSize } from '@/utils/openai-image-sizes';
import { REMIX_CHANGES_LIMIT } from '@/utils/remix-recipe';

type RemixOutput = Pick<GenerationConfig, 'aspectRatio' | 'imageSize'>;
const outputOption = 'min-h-10 rounded-lg border border-neutral-800 bg-neutral-900 px-1 text-sm text-neutral-400 transition-colors hover:border-neutral-600 aria-pressed:border-yellow-400/60 aria-pressed:bg-yellow-400/10 aria-pressed:text-yellow-200 focus-visible:outline focus-visible:outline-yellow-400 disabled:opacity-50';
const optionalBadge = 'rounded border border-neutral-700 px-1.5 py-0.5 text-xs font-normal text-neutral-400';
const requiredBadge = 'rounded border border-yellow-400/40 px-1.5 py-0.5 text-xs font-medium text-yellow-200';

export default function RemixModal({ template, providers, loggedIn, siteCredits, showMembershipPreview, localPreview = false, onClose, onLogin, onAdvanced, membershipHref, onCredits }: {
  template: TemplateSummary;
  providers: ImageProvider[];
  loggedIn: boolean;
  siteCredits?: number;
  showMembershipPreview?: boolean;
  localPreview?: boolean;
  onClose: () => void;
  onLogin?: () => void;
  onAdvanced?: () => void | Promise<void>;
  membershipHref?: string;
  onCredits?: (credits: number) => void;
}) {
  const locale = useLocale();
  const t = useTranslations('remix');
  const studio = useTranslations('generator');
  const api = useTranslations('personalApi');
  const errors = useTranslations('imageErrors');
  const membership = useTranslations('membership');
  const requiresSubject = template.remixRequiresSubject;
  const textFirst = template.remixInput === 'text' && !requiresSubject;
  const subject = template.remixSubject ?? 'person';
  const [file, setFile] = useState<File | null>(null);
  const [changes, setChanges] = useState('');
  const [preview, setPreview] = useState('');
  const [source, setSource] = useState<ImageSource>(providers[0] ?? 'site');
  const [output, setOutput] = useState<RemixOutput>({ aspectRatio: template.aspectRatio, imageSize: '1K' });
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [localChecked, setLocalChecked] = useState(false);
  const [insufficientCredits, setInsufficientCredits] = useState(false);
  const cost = IMAGE_CREDITS[output.imageSize];
  const showSiteCost = source === 'site' && (!loggedIn || siteCredits !== undefined);
  const shortOnCredits = source === 'site' && siteCredits !== undefined && siteCredits < cost;
  const description = changes.trim();
  const ready = requiresSubject ? Boolean(file) : Boolean(description || file);
  const originalLabel = t(template.remixInput === 'text' ? 'originalPrompt' : 'originalTemplate');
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
    setLocalChecked(false);
    setError('');
    setFile(next);
  }

  function updateOutput(patch: Partial<RemixOutput>) {
    setOutput(current => ({ ...current, ...patch }));
    setLocalChecked(false);
    setError('');
    setInsufficientCredits(false);
  }

  async function generate() {
    if (!ready || busy || (!localPreview && shortOnCredits)) return;
    if (localPreview) {
      setLocalChecked(true);
      return;
    }
    setBusy(true);
    setError('');
    setInsufficientCredits(false);
    try {
      const form = new FormData();
      if (description) form.set('changes', description);
      if (file) form.set('subject', file);
      const outcome = await generateRemixAction(template.id, form, source, output);
      const url = outcome.images?.[0]?.url;
      if (!outcome.success || !url) {
        setInsufficientCredits(outcome.errorCode === 'insufficientCredits');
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

  const textInput = (
    <label className="block space-y-2">
      <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
        {t('changesLabel')} <span className={optionalBadge}>{t('optionalInput')}</span>
      </span>
      <textarea rows={textFirst ? 4 : 3} maxLength={REMIX_CHANGES_LIMIT} value={changes} disabled={busy}
        onChange={event => { setChanges(event.target.value); setLocalChecked(false); setError(''); }}
        placeholder={t(textFirst ? 'changesExample' : 'subjectChangesExample')}
        className="block w-full resize-y rounded-xl border border-neutral-700 bg-neutral-900 p-3 text-sm leading-6 text-white placeholder:text-neutral-400 focus:border-yellow-300 focus:outline-none" />
    </label>
  );
  const imageInput = (
    <div className="space-y-2">
      <label className="flex min-h-20 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-neutral-700 p-3.5 hover:border-yellow-300 focus-within:border-yellow-300">
        {file && preview ? <img src={preview} alt={t('subjectPreview')} className="h-12 w-12 shrink-0 rounded-md object-cover" />
          : <ImagePlus size={21} className="shrink-0 text-yellow-300" />}
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {textFirst ? t(file ? 'replaceReference' : 'uploadReference') : t(file ? 'replaceFile' : 'upload', { subject: t(subject) })}
            <span className={requiresSubject ? requiredBadge : optionalBadge}>{t(requiresSubject ? 'requiredInput' : 'optionalInput')}</span>
          </span>
          <span className="mt-1 block truncate text-xs text-neutral-400">{file?.name || t('fileHint')}</span>
        </span>
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} aria-required={requiresSubject || undefined}
          onChange={event => { upload(event.target.files?.[0]); event.target.value = ''; }} className="sr-only" />
      </label>
      {file && <button type="button" disabled={busy}
        onClick={() => { setFile(null); setLocalChecked(false); setError(''); }}
        className="inline-flex items-center gap-1 rounded text-xs text-neutral-400 hover:text-white focus-visible:outline focus-visible:outline-yellow-400">
        <X size={14} aria-hidden="true" />{t('removeReference')}
      </button>}
    </div>
  );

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
            <p className="text-sm leading-6 text-neutral-300">{t(requiresSubject ? 'requiredSubjectHint' : 'inputsHint')}</p>
            {showSiteCost && <p aria-live="polite" className="text-xs text-neutral-400">{t('siteBilling', { size: output.imageSize, credits: cost })}</p>}
            {loggedIn || localPreview ? (
              <>
                <fieldset className="min-w-0 space-y-3">
                  <legend className="mb-2 text-xs font-medium text-yellow-200">{t(requiresSubject ? 'requiredSubjectRule' : 'inputRequirement')}</legend>
                  {textFirst ? <>{textInput}{imageInput}</> : <>{imageInput}{textInput}</>}
                </fieldset>
                <div className="space-y-3 border-y border-neutral-800 py-3">
                  <p className="text-xs text-neutral-400">{t('outputDefaults')}</p>
                  <fieldset disabled={busy}>
                    <legend className="mb-2 text-xs font-medium text-neutral-300">{studio('ratio')}</legend>
                    <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                      {IMAGE_ASPECT_RATIOS.map(ratio => (
                        <button key={ratio} type="button" aria-pressed={output.aspectRatio === ratio}
                          className={outputOption} onClick={() => updateOutput({ aspectRatio: ratio })}>{ratio}</button>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset disabled={busy}>
                    <legend className="mb-2 text-xs font-medium text-neutral-300">{t('quality')}</legend>
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                      {IMAGE_SIZES.map(size => (
                        <button key={size} type="button" aria-pressed={output.imageSize === size}
                          className={outputOption} onClick={() => updateOutput({ imageSize: size })}>{size}</button>
                      ))}
                    </div>
                    {source === 'openai' && <p className="mt-2 text-xs text-neutral-400">
                      {openAIImageSize(output.imageSize, output.aspectRatio).replace('x', ' × ')} px
                    </p>}
                  </fieldset>
                </div>
                <div className="space-y-2">
                  <label className="block space-y-1.5 text-sm">
                    <span className="text-neutral-300">{api('apiSource')}</span>
                    <SelectControl value={source} disabled={busy} onChange={event => { setSource(event.target.value as ImageSource); setInsufficientCredits(false); setError(''); }}>
                      <option value="site">{api('site')}</option>
                      {providers.map(provider => <option key={provider} value={provider}>{api(provider)}</option>)}
                    </SelectControl>
                  </label>
                  {source !== 'site' && <p className="text-xs text-neutral-400">{api('personalBilling')}</p>}
                  {localPreview && <p className="text-xs leading-5 text-neutral-400">{t('localPreviewHint')}</p>}
                </div>
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
                <button type="button" disabled={!ready || busy || (!localPreview && shortOnCredits)} onClick={generate}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 px-4 py-3 font-semibold text-neutral-950 hover:bg-yellow-300 disabled:opacity-45">
                  {busy ? <RefreshCw size={16} className="animate-spin" /> : <Sparkles size={16} />}
                  {!localPreview && shortOnCredits ? errors('insufficientCredits')
                    : t(localPreview ? 'checkLocalUpload' : busy ? 'generating' : result ? 'regenerate' : 'generate')}
                </button>
                {localChecked && <p role="status" className="text-sm text-emerald-200">
                  {t(file ? (description ? 'localCombinedReady' : 'localUploadReady') : 'localChangesReady', { ratio: output.aspectRatio, size: output.imageSize })}
                </p>}
                {showMembershipPreview && (insufficientCredits || shortOnCredits) && (
                  <Link href={'/' + locale + '/membership?from=remix'} className="block text-center text-sm text-yellow-200 underline-offset-4 hover:underline">
                    {membership('creditsLink')}
                  </Link>
                )}
                {result && <Link href={'/' + locale + '/works'} className="inline-flex items-center gap-1.5 text-sm text-yellow-200">
                  {t('saved')} <ArrowRight size={15} />
                </Link>}
              </>
            ) : <button type="button" onClick={onLogin} className="w-full rounded-xl bg-yellow-400 px-4 py-3 font-semibold text-black">{t('login')}</button>}
            {membershipHref ? (
              <Link href={membershipHref} className="inline-flex items-center gap-2 text-sm text-neutral-300 hover:text-yellow-200 focus-visible:outline focus-visible:outline-yellow-400">
                {originalLabel} <span className="inline-flex shrink-0 items-center gap-1 rounded border border-yellow-400/30 px-1.5 py-0.5 text-xs text-yellow-200">
                  <Crown size={12} aria-hidden="true" />{t('memberOnly')}
                </span>
              </Link>
            ) : onAdvanced && (
              <button type="button" disabled={busy} onClick={onAdvanced}
                className="inline-flex items-center gap-2 text-left text-sm text-neutral-300 hover:text-yellow-200 focus-visible:outline focus-visible:outline-yellow-400">
                {originalLabel} <span className="inline-flex shrink-0 items-center gap-1 rounded border border-yellow-400/30 px-1.5 py-0.5 text-xs text-yellow-200">
                  <Crown size={12} aria-hidden="true" />{t('memberOnly')}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
