import { fetch, ProxyAgent } from 'undici';
import type { GenerationConfig } from '@/types';
import type { ImageConnection } from '@/utils/image-settings';
import { ImageApiError } from '@/utils/image-api-errors';

type ImagePart = { data: string; mimeType: string };
type GeminiPart = { text: string } | { inlineData: ImagePart };
type GeminiError = { error?: { status?: string; message?: string; details?: {
  reason?: string; violations?: { quotaId?: string; quotaValue?: number | string }[];
}[] } };

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const proxy = process.env.GEMINI_HTTP_PROXY ? new ProxyAgent(process.env.GEMINI_HTTP_PROXY) : undefined;

async function requestGemini<T>(settings: ImageConnection, body?: object): Promise<T> {
  if (!settings.apiKey) throw new ImageApiError('noKey');
  const url = `${GEMINI_URL}/${encodeURIComponent(settings.model)}${body ? ':generateContent' : ''}`;
  let response;
  try {
    response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-goog-api-key': settings.apiKey, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      dispatcher: proxy,
      redirect: 'error',
      signal: AbortSignal.timeout(body ? 240_000 : 12_000),
    });
  } catch {
    throw new ImageApiError('network');
  }

  const payload = await response.json().catch(() => null);
  if (response.ok && payload) return payload as T;

  const providerError = (payload as GeminiError | null)?.error;
  const reasons = providerError?.details ?? [];
  if (response.status === 400 && providerError?.status === 'FAILED_PRECONDITION'
    && /user location is not supported/i.test(providerError.message ?? '')) {
    throw new ImageApiError('regionUnavailable');
  }
  if (response.status === 401 || reasons.some(detail => detail.reason === 'API_KEY_INVALID')) throw new ImageApiError('invalidKey');
  if (response.status === 402 || reasons.some(detail => detail.reason === 'BILLING_DISABLED')) throw new ImageApiError('billing');
  if (response.status === 403) throw new ImageApiError('permission');
  if (response.status === 404) throw new ImageApiError('modelUnavailable');
  if (response.status === 429) {
    const violations = reasons.flatMap(detail => detail.violations ?? []);
    const zeroFreeTierQuota = violations.some(item => /free.?tier/i.test(item.quotaId ?? '') &&
      (item.quotaValue === 0 || item.quotaValue === '0' || /\blimit:\s*0\b/i.test(providerError?.message ?? '')));
    if (zeroFreeTierQuota) throw new ImageApiError('billing');
    const shortWindow = violations.some(item => /perminute|persecond/i.test(item.quotaId ?? ''));
    throw new ImageApiError(shortWindow ? 'providerRateLimited' : 'quota');
  }
  if (response.status >= 500) throw new ImageApiError('network');
  throw new ImageApiError('generationFailed');
}

export async function testGeminiModel(settings: ImageConnection) {
  const model = await requestGemini<{ supportedGenerationMethods?: string[] }>(settings);
  if (!model.supportedGenerationMethods?.includes('generateContent')) throw new ImageApiError('modelUnavailable');
}

export async function generateGeminiImage(settings: ImageConnection, config: GenerationConfig, parts: GeminiPart[]) {
  const result = await requestGemini<{
    candidates?: { content?: { parts?: { inlineData?: ImagePart; thought?: boolean }[] } }[];
  }>(settings, {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: ['IMAGE'],
      imageConfig: { aspectRatio: config.aspectRatio, imageSize: config.imageSize },
    },
  });

  const image = result.candidates?.flatMap(candidate => candidate.content?.parts ?? [])
    .find(part => !part.thought && part.inlineData?.data && /^image\/(jpeg|png|webp)$/.test(part.inlineData.mimeType))?.inlineData;
  if (!image) throw new ImageApiError('generationFailed');
  return image;
}
