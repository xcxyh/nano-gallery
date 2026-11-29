'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { saveRemixRecipe } from '@/app/[locale]/admin/templates/[id]/remix/actions';
import RemixModal from '@/components/RemixModal';
import type { TemplateSummary } from '@/types';
import type { ImageProvider, SiteImageOption } from '@/utils/image-options';
import { REMIX_SUBJECTS, type RemixRecipe } from '@/utils/remix-recipe';
import { templateReferencePaths } from '@/utils/template-reference-paths';

export default function AdminRemixEditor({ template, recipe, providers, siteOptions, coverAvailable }: {
  template: TemplateSummary;
  recipe: RemixRecipe | null;
  providers: ImageProvider[];
  siteOptions: SiteImageOption[];
  coverAvailable: boolean;
}) {
  const t = useTranslations('remix');
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setNotice('');
    try {
      const result = await saveRemixRecipe(template.id, form);
      setNotice(result);
      if (result === 'savedRecipe') router.refresh();
    } catch {
      setNotice('generationFailed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form onSubmit={save} className="mt-6 space-y-5 rounded-xl border border-neutral-800 bg-neutral-900/60 p-5">
        <fieldset disabled={busy} className="space-y-5">
          <label className="block space-y-2">
            <span className="block text-sm">{t('subjectLabel')}</span>
            <select name="subject" defaultValue={recipe?.subject ?? 'person'} className="rounded-lg border border-neutral-700 bg-neutral-950 p-2">
              {REMIX_SUBJECTS.map(subject => <option key={subject} value={subject}>{t(subject)}</option>)}
            </select>
          </label>
          <label className="block space-y-2">
            <span className="block text-sm">{t('instructions')}</span>
            <span className="block text-xs text-neutral-400">{t('instructionsHint')}</span>
            <textarea name="instructions" required maxLength={3000} rows={5} defaultValue={recipe?.instructions}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 p-3 text-sm" />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="requiresSubject" defaultChecked={template.remixRequiresSubject} className="mt-1 accent-yellow-400" />
            <span>
              {t('requireSubjectUpload')}
              <span className="mt-1 block text-xs text-neutral-400">{t('requireSubjectUploadHint')}</span>
            </span>
          </label>
          {coverAvailable && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="useCover" defaultChecked={recipe?.useCover ?? true} className="accent-yellow-400" />
            {t('useCover')}
          </label>}
          {template.referenceCount > 0 && (
            <div>
              <p className="mb-2 text-sm">{t('fixedReferences')}</p>
              <p className="mb-3 text-xs text-neutral-400">{t('fixedHint')}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {templateReferencePaths(template.id, template.referenceCount).map((url, index) => (
                  <label key={url} className="cursor-pointer rounded-lg border border-neutral-800 p-2 text-sm">
                    <img src={url} alt={t('reference', { number: index + 1 })} loading="lazy" className="mb-2 h-20 w-full rounded object-cover" />
                    <input type="checkbox" name="fixed" value={index} defaultChecked={recipe?.fixedReferences.includes(index)} className="mr-2 accent-yellow-400" />
                    {t('keepReference', { number: index + 1 })}
                  </label>
                ))}
              </div>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="enabled" defaultChecked={recipe?.enabled} className="accent-yellow-400" />
            {t('enable')}
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="rounded-lg bg-yellow-400 px-4 py-2 font-semibold text-black">{t('saveRecipe')}</button>
            {recipe && <button type="button" onClick={() => setPreview(true)} className="rounded-lg border border-neutral-700 px-4 py-2">{t('previewRecipe')}</button>}
          </div>
        </fieldset>
        {notice && <p role="status" className={notice === 'savedRecipe' ? 'text-sm text-emerald-300' : 'text-sm text-red-300'}>{t(notice)}</p>}
      </form>
      {preview && recipe && <RemixModal template={{ ...template, remixInput: 'image', remixSubject: recipe.subject }} providers={providers} siteOptions={siteOptions}
        loggedIn onClose={() => setPreview(false)} />}
    </>
  );
}
