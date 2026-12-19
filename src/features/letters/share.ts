/**
 * Sharing a sealed letter (S10): copy, WhatsApp, Telegram, email, and the
 * device's own share sheet ("Xabarlar"). Maktora sends nothing here; these
 * open the sender's own apps with the link filled in.
 */

/** The recipient's address for a letter: <app>/letter/<token> (English: /en/letter/…). */
export function letterUrl(appUrl: string, token: string, locale: 'uz' | 'en' = 'uz'): string {
  const base = appUrl.replace(/\/+$/u, '');
  return `${base}${locale === 'en' ? '/en' : ''}/letter/${token}`;
}

/** The link as shown to the sender, without the scheme ("maktora.uz/letter/…"). */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//u, '');
}

export interface ShareTargets {
  whatsapp: string;
  telegram: string;
  email: string;
  messages: string;
}

export function shareTargets(url: string, message: string, subject: string): ShareTargets {
  const text = `${message}\n${url}`;
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(text)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(message)}`,
    email: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`,
    // "sms:?&body=" is understood by both iOS and Android messaging apps.
    messages: `sms:?&body=${encodeURIComponent(text)}`,
  };
}
