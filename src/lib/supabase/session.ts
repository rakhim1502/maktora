import { createServerClient } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';
import { getSupabasePublicEnv, isSupabaseConfigured } from '@/lib/env';

/** Supabase stores the session in cookies named `sb-<ref>-auth-token[.N]`. */
export function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some(({ name }) => name.startsWith('sb-') && name.includes('-auth-token'));
}

/**
 * Refreshes the Supabase session (if any) and writes rotated auth cookies onto
 * `response`. Runs in `src/proxy.ts`.
 *
 * Anonymous visitors (no auth cookie) are skipped entirely, so marketing pages
 * and recipient letters never wait on a network round trip to Supabase.
 *
 * This only keeps the session fresh. It is NOT authorization: every protected
 * page, Server Action and Route Handler verifies the user itself.
 */
export async function refreshSupabaseSession(
  request: NextRequest,
  response: NextResponse,
): Promise<void> {
  if (!isSupabaseConfigured() || !hasSupabaseAuthCookie(request)) return;

  const env = getSupabasePublicEnv();
  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value, options } of cookiesToSet) {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          }
          for (const [key, value] of Object.entries(headers)) {
            response.headers.set(key, value);
          }
        },
      },
    },
  );

  // getClaims() validates the JWT (locally when the project uses asymmetric
  // signing keys) and triggers a refresh when the access token has expired.
  await supabase.auth.getClaims();
}
