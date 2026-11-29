const REFERENCE_ROOT = '/api/template-references';

export function templateReferencePaths(id: string, count: number) {
  return Array.from({ length: count }, (_, index) => `${REFERENCE_ROOT}/${id}/${index}`);
}

export function parseTemplateReference(value: string) {
  const match = /^\/api\/template-references\/([1-9]\d{0,18})\/(0|[1-9]\d{0,4})$/.exec(value);
  return match ? { templateId: match[1], index: Number(match[2]) } : null;
}
