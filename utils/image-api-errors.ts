export type ImageApiFailure = 'disabled' | 'noKey' | 'personalKeyMissing' | 'invalidKey' | 'permission' | 'modelUnavailable' | 'quota' | 'network' | 'regionUnavailable' | 'generationFailed' | 'invalidReferences' | 'insufficientCredits' | 'invalidSubject' | 'invalidRemixChanges' | 'remixInputRequired' | 'remixSubjectRequired' | 'remixUnavailable' | 'generationInProgress' | 'generationCooldown' | 'dailyGenerationLimit';

export class ImageApiError extends Error {
  constructor(public code: ImageApiFailure) {
    super(code);
  }
}
