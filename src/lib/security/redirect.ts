/**
 * Open-redirect protection for `?next=` parameters.
 *
 * Only same-site absolute paths are accepted: "/dashboard", "/en/create?x=1".
 * Anything that a browser could resolve to another origin — "//evil.com",
 * "/\evil.com", "https://…", "javascript:…", or control characters — falls
 * back to `fallback`.
 */
export function safeNextPath(value: unknown, fallback = '/dashboard'): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  try {
    // Resolving against a dummy origin must not change the origin.
    const url = new URL(value, 'https://maktora.invalid');
    if (url.origin !== 'https://maktora.invalid') return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
