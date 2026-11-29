'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import SelectControl from '@/components/SelectControl';
import { findImageModel, IMAGE_MODELS, IMAGE_PROVIDERS, IMAGE_SIZES, type ImageProvider, type ImageSelection, type SiteImageOption } from '@/utils/image-options';

export function useImageService(siteOptions: SiteImageOption[], personalProviders: ImageProvider[]) {
  const [choice, setChoice] = useState<ImageSelection | null>(null);
  const services = [
    ...siteOptions.map(option => ({
      ...option, id: 'site:' + option.provider, source: 'site' as const,
    })),
    ...IMAGE_PROVIDERS.map(provider => ({
      provider, id: 'personal:' + provider, source: 'personal' as const,
      defaultModel: IMAGE_MODELS[provider][0].id, models: IMAGE_MODELS[provider].map(model => model.id),
      status: personalProviders.includes(provider) ? 'ready' : 'unconfigured',
    })),
  ];
  const initial = services.find(service => service.status === 'ready') ?? services[0];
  const selection = choice ?? { source: initial.source, provider: initial.provider, model: initial.defaultModel };
  const selectedService = services.find(service => service.id === selection.source + ':' + selection.provider);
  const model = findImageModel(selection.provider, selection.model);
  const ready = selectedService?.status === 'ready' && selectedService.models.includes(selection.model);
  const selectableModels = IMAGE_MODELS[selection.provider].filter(model => selectedService?.models.includes(model.id));
  const sizes = IMAGE_SIZES.filter(size => model?.credits[size] !== undefined);

  return {
    services, selection, model, sizes, ready, selectableModels,
    selectService(id: string) {
      const service = services.find(service => service.id === id && service.status === 'ready');
      if (service) setChoice({ source: service.source, provider: service.provider, model: service.defaultModel });
    },
    selectModel(id: string) {
      if (selectableModels.some(model => model.id === id)) setChoice({ ...selection, model: id });
    },
  };
}

export default function ImageServicePicker({ picker, disabled, onChange }: {
  picker: ReturnType<typeof useImageService>;
  disabled: boolean;
  onChange: () => void;
}) {
  const t = useTranslations('personalApi');
  const { selection, services, selectableModels, ready } = picker;
  const serviceId = selection.source + ':' + selection.provider;
  const modelVisible = selectableModels.some(model => model.id === selection.model);

  return (
    <div className="grid gap-3 min-[440px]:grid-cols-2">
      <label className="block min-w-0 space-y-1.5 text-sm text-neutral-300">
        <span>{t('apiSource')}</span>
        <SelectControl value={serviceId} disabled={disabled} onChange={event => {
          picker.selectService(event.target.value); onChange();
        }}>
          {services.map(service => (
            <option key={service.id} value={service.id} disabled={service.status !== 'ready'}>
              {t(service.source === 'site' ? 'siteProvider' : 'personalProvider', { provider: t(service.provider) })}
              {service.status !== 'ready' ? ' · ' + t('service_' + service.status) : ''}
            </option>
          ))}
        </SelectControl>
      </label>
      <label className="block min-w-0 space-y-1.5 text-sm text-neutral-300">
        <span>{t('imageModel')}</span>
        <SelectControl value={selection.model} disabled={disabled || !selectableModels.length} onChange={event => {
          picker.selectModel(event.target.value); onChange();
        }}>
          {!modelVisible && <option value={selection.model} disabled>{t('service_unavailable')}</option>}
          {selectableModels.map(model => <option key={model.id} value={model.id}>{model.label}</option>)}
        </SelectControl>
      </label>
      {!ready && <p className="text-xs text-neutral-400 min-[440px]:col-span-2">{t('chooseAvailableService')}</p>}
      {ready && selection.source === 'personal' && <p className="text-xs text-neutral-400 min-[440px]:col-span-2">{t('personalBilling')}</p>}
    </div>
  );
}
