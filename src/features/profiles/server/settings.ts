import 'server-only';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { AccountSettings, AnalyticsLevel, RetentionPolicy } from '../settings';

/** D7/D8: the signed-in user's settings, read as them (RLS). Null if not signed in. */
export async function getAccountSettings(userId: string): Promise<AccountSettings | null> {
  const supabase = await createSupabaseServerClient();
  const [profile, claims, factors] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'display_name, signature_style, notify_on_open, notify_on_reaction, notify_before_reveal, analytics_level, retention_policy',
      )
      .eq('id', userId)
      .maybeSingle(),
    supabase.auth.getClaims(),
    supabase.auth.mfa.listFactors(),
  ]);
  if (profile.error) throw new Error('Could not load the settings.');
  if (!profile.data) return null;
  const p = profile.data;
  const email = claims.data?.claims?.email;
  return {
    displayName: p.display_name ?? '',
    email: typeof email === 'string' ? email : null,
    signatureStyle: p.signature_style === 'serif' ? 'serif' : 'script',
    notifyOnOpen: p.notify_on_open,
    notifyOnReaction: p.notify_on_reaction,
    notifyBeforeReveal: p.notify_before_reveal,
    analyticsLevel: p.analytics_level as AnalyticsLevel,
    retentionPolicy: p.retention_policy as RetentionPolicy,
    twoStep: (factors.data?.totp ?? []).some((f) => f.status === 'verified'),
  };
}
