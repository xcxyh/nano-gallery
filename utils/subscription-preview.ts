export const MEMBERSHIP_EXPERIMENT = 'creator-plans-v4';
export const MEMBERSHIP_PLANS = [
  { id: 'starter', month: 19, year: 199, credits: 200 },
  { id: 'creator', month: 39, year: 439, credits: 420 },
  { id: 'pro', month: 69, year: 819, credits: 750 },
] as const;
export type MembershipPlan = typeof MEMBERSHIP_PLANS[number];
export type BillingCycle = 'month' | 'year';
export type PreviewEvent = 'view' | 'plan_click';
export type PreviewSource = 'gallery' | 'credits' | 'remix' | 'direct';
export type PlanSelection = { planId: MembershipPlan['id']; cycle: BillingCycle };

export function subscriptionPreviewEnabled() {
  return process.env.NODE_ENV === 'development' || process.env.SUBSCRIPTION_PREVIEW_ENABLED === '1';
}

export function previewSource(value: unknown): PreviewSource {
  return value === 'gallery' || value === 'credits' || value === 'remix' ? value : 'direct';
}
