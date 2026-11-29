export const REMIX_SUBJECTS = ['person', 'product', 'pet', 'subject'] as const;
export type RemixSubject = typeof REMIX_SUBJECTS[number];
export type RemixInput = 'text' | 'image';
export const REMIX_CHANGES_LIMIT = 2000;

export type RemixRecipe = {
  enabled: boolean;
  subject: RemixSubject;
  instructions: string;
  useCover: boolean;
  fixedReferences: number[];
};

export function isRemixSubject(value: unknown): value is RemixSubject {
  return value === 'person' || value === 'product' || value === 'pet' || value === 'subject';
}

export function inferRemixSubject(title: string): RemixSubject {
  if (/宠物|小猫|小狗|\b(?:cats?|dogs?|pets?)\b/i.test(title)) return 'pet';
  if (/产品|垂直爆炸|商品|\bproducts?\b/i.test(title)) return 'product';
  if (/人物|穿搭|阿凡达|合影|人像|自拍|portrait|selfie|avatar/i.test(title)) return 'person';
  return 'subject';
}

export function readRemixRecipe(value: unknown): RemixRecipe | null {
  if (!value || typeof value !== 'object') return null;
  const recipe = value as Partial<RemixRecipe>;
  if (typeof recipe.enabled !== 'boolean' || !isRemixSubject(recipe.subject) ||
      typeof recipe.instructions !== 'string' || !recipe.instructions.trim() || recipe.instructions.length > 3000 ||
      typeof recipe.useCover !== 'boolean' || !Array.isArray(recipe.fixedReferences) ||
      recipe.fixedReferences.length > 4 ||
      !recipe.fixedReferences.every(index => Number.isInteger(index) && index >= 0 && index < 100000) ||
      new Set(recipe.fixedReferences).size !== recipe.fixedReferences.length) return null;

  return { ...recipe, instructions: recipe.instructions.trim() } as RemixRecipe;
}
