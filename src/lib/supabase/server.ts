import 'server-only';

import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getSupabasePublicEnv } from '@/lib/env';
import type { Database } from '@/types/database';

/**
 * Supabase client for Server Components, Server Actions and Route Handlers,
 * acting AS THE SIGNED-IN USER (RLS applies). Create one per request.
 *
 * In Server Components cookies are read-only; the session refresh in
 * `src/proxy.ts` keeps the auth cookies fresh, so the failed write there is
 * expected and safely ignored.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient<Database>> {
  const env = getSupabasePublicEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called from a Server Component: cookies are read-only there.
          }
        },
      },
    },
  );
}
