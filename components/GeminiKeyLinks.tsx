import { useTranslations } from 'next-intl';

export default function GeminiKeyLinks() {
  const t = useTranslations('personalApi');
  const link = 'underline decoration-neutral-600 underline-offset-4 hover:text-yellow-200 focus-visible:outline focus-visible:outline-yellow-400';

  return (
    <div className="mb-4 space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-yellow-300">
        <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer" className={link}>{t('cloudCredentials')}</a>
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className={link}>{t('getKey')}</a>
      </div>
      <p className="leading-relaxed text-neutral-400">
        {t('keyAccessHint')}{' '}
        <a href="https://aistudio.google.com/docs/api-key#cloud-console" target="_blank" rel="noreferrer" className={link}>{t('cloudKeyInstructions')}</a>
      </p>
    </div>
  );
}
