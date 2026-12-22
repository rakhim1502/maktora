/**
 * Content-Security-Policy for every page (set in src/proxy.ts).
 *
 * Two policies, because a nonce only works on pages rendered per request:
 * - **Pages that show people's words** (the recipient's letter, the studio,
 *   the desk, settings, the second sign-in step, dev fixtures) are dynamic, so
 *   they get a fresh nonce: only Next.js's own scripts carrying it run
 *   ('strict-dynamic' lets those load their chunks). An injected inline script
 *   would not run there.
 * - **Static pages** (marketing, sign-in forms) hold no user content and are
 *   prerendered once, so they cannot carry a per-request nonce; they allow
 *   inline scripts from this origin only.
 *
 * Both forbid plugins, framing (except the Mini App entry, by Telegram Web),
 * foreign <base> and foreign form targets, and
 * limit network access to this site and its Supabase project (uploads go to
 * storage directly; photos, voice and film come from short-lived signed URLs).
 */

export interface CspInput {
  /** Per-request nonce, or null for a prerendered page. */
  nonce: string | null;
  /** NEXT_PUBLIC_SUPABASE_URL, if configured. */
  supabaseUrl?: string | null;
  /** next dev needs eval for fast refresh, and serves over http. */
  dev?: boolean;
  /** Origins allowed to frame the page (only the Mini App's entry: Telegram Web). */
  frameAncestors?: string[];
}

/** Where people's words are shown, or the page is always rendered per request. */
const NONCE_PATHS = [
  /^\/letter\/[^/]+$/u,
  /^\/create(?:\/|$)/u,
  /^\/dashboard$/u,
  /^\/letters(?:\/|$)/u,
  /^\/settings(?:\/|$)/u,
  /^\/admin(?:\/|$)/u,
  /^\/login\/verify$/u,
  /^\/tg$/u,
  /^\/dev\//u,
];

/**
 * The Mini App's entry. Telegram Web shows Mini Apps in a frame, so this one
 * page may be framed by it (it only explains that Maktora opens in the
 * Telegram app or a browser: sign-in cookies do not work in a foreign frame).
 */
export const MINI_APP_FRAME_ANCESTORS = ['https://web.telegram.org'];

export function isMiniAppEntry(pathname: string): boolean {
  return pathname === '/tg';
}

/** `pathname` without the /en prefix. */
export function needsNonce(pathname: string): boolean {
  return NONCE_PATHS.some((pattern) => pattern.test(pathname));
}

function origin(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.hostname === 'localhost' ? parsed.origin : null;
  } catch {
    return null;
  }
}

export function buildCsp({
  nonce,
  supabaseUrl,
  dev = false,
  frameAncestors = [],
}: CspInput): string {
  const supabase = origin(supabaseUrl);
  const realtime = supabase ? supabase.replace(/^http/u, 'ws') : null;
  const extra = (...values: (string | null)[]) => values.filter(Boolean).join(' ');

  const script = nonce
    ? `'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`
    : `'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`;

  const directives = [
    "default-src 'self'",
    `script-src ${script}`,
    // React and Motion write style attributes; styles cannot run code.
    "style-src 'self' 'unsafe-inline'",
    `img-src ${extra("'self'", 'data:', 'blob:', supabase)}`,
    `media-src ${extra("'self'", 'blob:', supabase)}`,
    `connect-src ${extra("'self'", supabase, realtime)}`,
    "font-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    // Sign-in with Google or Apple goes through Supabase Auth.
    `form-action ${extra("'self'", supabase, 'https://accounts.google.com', 'https://appleid.apple.com')}`,
    "frame-src 'none'",
    frameAncestors.length > 0
      ? `frame-ancestors 'self' ${frameAncestors.join(' ')}`
      : "frame-ancestors 'none'",
  ];
  if (!dev) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}

/** A random nonce (128 bits, base64), from the Web Crypto API the proxy runs on. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
