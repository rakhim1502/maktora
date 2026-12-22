/**
 * Auth endpoints outside the locale router (under /api, so the proxy does not
 * rewrite them).
 */

/** Finishes every email link and OAuth sign-in: verifies, sets the session, redirects. */
export const CONFIRM_ROUTE = '/api/auth/confirm';

/** Telegram sends people back here after "Telegram orqali davom etish". */
export const TELEGRAM_CALLBACK_ROUTE = '/api/auth/telegram/callback';

/** Lands the link that confirms an email added to a Telegram account. */
export const EMAIL_ADD_ROUTE = '/api/auth/email-add';

/** Receives Supabase's Send Email Hook. */
export const EMAIL_HOOK_ROUTE = '/api/auth/email-hook';

/** Paths that need a signed-in user (checked again by every page and action). */
export const PROTECTED_PREFIXES = ['/dashboard', '/create', '/letters', '/settings'] as const;

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
