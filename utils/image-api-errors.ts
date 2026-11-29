export type ImageApiFailure = 'disabled' | 'noKey' | 'personalKeyMissing' | 'invalidKey' | 'permission' | 'modelUnavailable' | 'quota' | 'network' | 'regionUnavailable' | 'generationFailed' | 'invalidReferences' | 'insufficientCredits' | 'invalidSubject' | 'remixUnavailable';

export class ImageApiError extends Error {
  constructor(public code: ImageApiFailure) {
    super(code);
  }
}
