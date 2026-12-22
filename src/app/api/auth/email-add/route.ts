import { isAuthApiError } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { isPlaceholderEmail } from '@/features/auth/telegram-identity';
import { emailAddKey, verifyEmailAdd } from '@/features/profiles/email-add-token';
import { getPathname } from '@/i18n/navigation';
import { isSupabaseConfigured } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Lands the link that adds an email to a Telegram account. The signed link
 * proves the person reads that inbox; the address is then set as confirmed.
 * Only an account that still has its placeholder can be changed this way, so
 * an old link cannot replace an address added since.
 *
 * Results go back to the account settings as `?email=added|taken|expired`.
 */
export async function GET(request: NextRequest) {
  const key = emailAddKey();
  const claim =
    key && isSupabaseConfigured()
      ? verifyEmailAdd(key, request.nextUrl.searchParams.get('token'))
      : null;
  const back = (result: 'added' | 'taken' | 'expired', locale: 'uz' | 'en') =>
    NextResponse.redirect(
      new URL(
        getPathname({
          href: { pathname: '/settings/account', query: { email: result } },
          locale,
        }),
        request.url,
      ),
    );

  if (!claim) return back('expired', 'uz');
  try {
    const admin = createAdminClient();
    const { data } = await admin.auth.admin.getUserById(claim.userId);
    if (!data.user || !isPlaceholderEmail(data.user.email)) return back('expired', claim.locale);
    const { error } = await admin.auth.admin.updateUserById(claim.userId, {
      email: claim.email,
      email_confirm: true,
    });
    if (error) {
      const taken = isAuthApiError(error) && error.code === 'email_exists';
      return back(taken ? 'taken' : 'expired', claim.locale);
    }
    return back('added', claim.locale);
  } catch {
    return back('expired', claim.locale);
  }
}
