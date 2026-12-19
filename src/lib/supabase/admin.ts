import 'server-only';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminEnv } from '@/lib/env';
import type { Database } from '@/types/database';

/**
 * SERVICE-ROLE client. Bypasses Row Level Security.
 *
 * Use ONLY in server modules that enforce their own authorization:
 *  - recipient access by token hash (returns a minimal, filtered DTO),
 *  - upload verification, scheduled jobs, account deletion.
 *
 * `server-only` makes any client-side import a build error, and ESLint
 * restricts which folders may import this module.
 */
export function createAdminClient(): SupabaseClient<Database> {
  const env = getSupabaseAdminEnv();
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
