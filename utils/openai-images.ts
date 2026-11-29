import { createHash } from 'node:crypto';
import { fetch, FormData, ProxyAgent } from 'undici';
import sharp from 'sharp';
import type { GenerationConfig } from '@/types';
import { ImageApiError } from '@/utils/image-api-errors';
import { openAIImageSize } from '@/utils/openai-image-sizes';

const url = 'https://api.openai.com/v1';
const proxy = process.env.OPENAI_HTTP_PROXY ? new ProxyAgent(process.env.OPENAI_HTTP_PROXY) : undefined;

async function requestOpenAI<T>(apiKey: string, path: string, body?: FormData | string): Promise<T> {
  if (!apiKey) throw new ImageApiError('noKey');
  const headers = { Authorization: 'Bearer ' + apiKey, ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}) };

  let response;
  try {
    response = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers,
      body,
      dispatcher: proxy,
      redirect: 'error',
      signal: AbortSignal.timeout(body ? 240_000 : 12_000),
    });
  } catch {
    throw new ImageApiError('network');
  }

  const payload = await response.json().catch(() => null);
  if (response.ok && payload) return payload as T;
  if (response.status === 401) throw new ImageApiError('invalidKey');
  if (response.status === 402 || ['insufficient_quota', 'billing_hard_limit_reached'].includes(payload?.error?.code)) throw new ImageApiError('billing');
  if (response.status === 403) throw new ImageApiError('permission');
  if (response.status === 404) throw new ImageApiError('modelUnavailable');
  if (response.status === 429) throw new ImageApiError('providerRateLimited');
  if (response.status >= 500) throw new ImageApiError('network');
  throw new ImageApiError('generationFailed');
}

export async function testOpenAIModel(apiKey: string, model: string) {
  const result = await requestOpenAI<{ id?: string }>(apiKey, '/models/' + encodeURIComponent(model));
  if (result.id !== model) throw new ImageApiError('modelUnavailable');
}

type ImageInput = { mimeType: string; data: string };

async function normalizeReference(image: ImageInput) {
  const source = Buffer.from(image.data, 'base64');
  if (/^image\/(png|jpeg|webp)$/.test(image.mimeType)) {
    return new Blob([new Uint8Array(source)], { type: image.mimeType });
  }

  const png = await sharp(source, { limitInputPixels: 40_000_000 }).rotate().png().toBuffer();
  return new Blob([new Uint8Array(png)], { type: 'image/png' });
}

export async function prepareOpenAIImageRequest(model: string, userId: string, prompt: string, config: GenerationConfig, references: ImageInput[]) {
  if (references.length > 16) throw new ImageApiError('invalidReferences');

  const params = {
    model, prompt,
    size: openAIImageSize(config.imageSize, config.aspectRatio),
    quality: 'medium',
    output_format: 'png',
    safety_identifier: createHash('sha256').update('nano-gallery:' + userId).digest('hex'),
  };
  if (!references.length) return { path: '/images/generations', body: JSON.stringify(params) };

  const inputs = await Promise.all(references.map(normalizeReference)).catch(() => {
    throw new ImageApiError('invalidReferences');
  });
  const form = new FormData();
  Object.entries(params).forEach(([name, value]) => form.set(name, value));
  inputs.forEach((image, index) => {
    const ext = image.type === 'image/jpeg' ? 'jpg' : image.type.slice(6);
    form.append('image[]', image, 'reference-' + (index + 1) + '.' + ext);
  });
  return { path: '/images/edits', body: form };
}

export async function generateOpenAIImage(apiKey: string, request: Awaited<ReturnType<typeof prepareOpenAIImageRequest>>) {
  const result = await requestOpenAI<{ data?: { b64_json?: string }[] }>(apiKey, request.path, request.body);
  const data = result.data?.[0]?.b64_json;
  if (!data) throw new ImageApiError('generationFailed');
  return { data, mimeType: 'image/png' };
}
