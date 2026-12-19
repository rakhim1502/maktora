import 'server-only';

import { cache } from 'react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  isCreditInput,
  isSubscriptionInput,
  resolveEntitlements,
  type Entitlements,
} from '../entitlements';

/**
 * The signed-in user's entitlements, read as that user (RLS: own rows only).
 * Publishing (Phase 4) checks this on the server before sealing a letter and
 * consumes a credit in the same step.
 */
export const getEntitlements = cache(async (): Promise<Entitlements> => {
  const supabase = await createSupabaseServerClient();
  const [subscriptions, credits] = await Promise.all([
    supabase.from('subscriptions').select('plan_id, status, current_period_end'),
    supabase.from('letter_credits').select('source, consumed_at'),
  ]);
  if (subscriptions.error || credits.error) {
    throw new Error('Could not load entitlements.');
  }
  return resolveEntitlements({
    subscriptions: subscriptions.data.filter(isSubscriptionInput),
    credits: credits.data.filter(isCreditInput),
    now: new Date(),
  });
});
