'use server';

import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MEMBERSHIP_EXPERIMENT, MEMBERSHIP_PLANS, previewSource, subscriptionPreviewEnabled, type PlanSelection, type PreviewEvent, type PreviewSource } from '@/utils/subscription-preview';
import { supabaseAdmin } from '@/utils/supabase/admin';
import { createClient } from '@/utils/supabase/server';
import { isGalleryAdmin } from '@/utils/admin';

const prototype = process.env.NODE_ENV === 'development';
const localDirectory = process.env.SUBSCRIPTION_PREVIEW_DATA_DIR || join(tmpdir(), 'nano-gallery-subscription-preview');

async function previewSubject(visitor: string) {
  if (!prototype) {
    const client = await createClient();
    const { data: { user } } = await client.auth.getUser();
    if (user) {
      const { data } = await client.from('profiles').select('role').eq('id', user.id).maybeSingle();
      return data?.role === 'user' ? 'account:' + user.id : null;
    }
  }
  const isVisitorId = typeof visitor === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(visitor);
  return isVisitorId ? 'visitor:' + visitor.toLowerCase() : null;
}

export async function recordMembershipPreview(event: PreviewEvent, source: PreviewSource, visitor: string, selection?: PlanSelection) {
  if (!subscriptionPreviewEnabled() || (event !== 'view' && event !== 'plan_click')) return false;
  const plan = MEMBERSHIP_PLANS.find(item => item.id === selection?.planId);
  const cycle = selection?.cycle;
  if (event !== 'view' && (!plan || (cycle !== 'month' && cycle !== 'year'))) return false;
  try {
    const identity = await previewSubject(visitor);
    if (!identity) return false;
    const experiment = MEMBERSHIP_EXPERIMENT;
    const subject = createHash('sha256').update(experiment + ':' + identity).digest('hex');
    const planId = event === 'view' ? '-' : plan!.id;
    const billing = event === 'view' ? '-' : cycle!;
    const price = event === 'view' ? null : plan![cycle!];
    const entry = { experiment, subject_id: subject, event, source: previewSource(source), plan_id: planId,
      billing_cycle: billing, displayed_price: price };

    if (prototype) {
      await mkdir(localDirectory, { mode: 0o700, recursive: true });
      await writeFile(join(localDirectory, experiment + '-' + subject + '-' + event + '-' + planId + '-' + billing + '.json'), JSON.stringify(entry), { flag: 'wx', mode: 0o600 });
    } else {
      const { error } = await supabaseAdmin.from('subscription_preview_events')
        .upsert(entry, { onConflict: 'experiment,subject_id,event,plan_id,billing_cycle', ignoreDuplicates: true });
      if (error) return false;
    }

    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EEXIST';
  }
}

export async function loadMembershipPreviewAccess() {
  if (!subscriptionPreviewEnabled()) return { canRespond: false, canReadStats: false };
  if (prototype) return { canRespond: true, canReadStats: true };
  const admin = await isGalleryAdmin();
  return { canRespond: !admin, canReadStats: admin };
}

export async function membershipPreviewStats() {
  if (!(await loadMembershipPreviewAccess()).canReadStats) return null;
  type Rollup = {
    totals: Record<PreviewEvent, number>;
    plans: { plan: string; cycle: string; clicks: number }[];
  };
  try {
    if (!prototype) {
      const { data, error } = await supabaseAdmin.rpc('subscription_preview_stats', { release_id: MEMBERSHIP_EXPERIMENT });
      return error ? null : data as Rollup;
    }

    const seen = { view: new Set<string>(), plan_click: new Set<string>() };
    const plans = new Map<string, { plan: string; cycle: string; clicks: Set<string> }>();
    const names = await readdir(localDirectory).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const files = names.filter(name => name.startsWith(MEMBERSHIP_EXPERIMENT + '-') && name.endsWith('.json'));
    await Promise.all(files.map(async name => {
      try {
        const entry = JSON.parse(await readFile(join(localDirectory, name), 'utf8'));
        if (entry.experiment !== MEMBERSHIP_EXPERIMENT || !Object.hasOwn(seen, entry.event)) return;
        const event = entry.event as PreviewEvent;
        seen[event].add(entry.subject_id);
        if (event === 'view') return;
        const key = entry.plan_id + ':' + entry.billing_cycle;
        const row = plans.get(key) ?? { plan: entry.plan_id, cycle: entry.billing_cycle, clicks: new Set<string>() };
        row.clicks.add(entry.subject_id);
        plans.set(key, row);
      } catch {
        // A concurrent write might still be in progress. The next refresh will count it.
      }
    }));
    return {
      totals: { view: seen.view.size, plan_click: seen.plan_click.size },
      plans: [...plans.values()].map(row => ({ plan: row.plan, cycle: row.cycle, clicks: row.clicks.size })),
    } satisfies Rollup;
  } catch {
    return null;
  }
}
