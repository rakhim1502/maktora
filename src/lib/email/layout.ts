/**
 * The one HTML email layout, in the product's stationery: ivory ground, a paper
 * card, serif headings, a burgundy button. Table-based with inline styles,
 * because that is what email clients render reliably.
 *
 * Every value is escaped here, so templates pass plain text only.
 */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailLayoutInput {
  locale: 'uz' | 'en';
  /** Inbox preview line, hidden in the body. */
  preheader: string;
  heading: string;
  paragraphs: string[];
  /** A button. The URL must be absolute https (or http on localhost). */
  action?: { label: string; url: string; fallbackLabel: string };
  /** A one-time code shown large (reauthentication). */
  code?: string;
  footer: string;
  tagline: string;
}

const COLORS = {
  ivory: '#F5F0E7',
  paper: '#FBF8F2',
  ink: '#292522',
  muted: '#5E5650',
  burgundy: '#642B3B',
  hairline: '#E2DACD',
};

const SERIF = "'Cormorant Garamond', Garamond, Georgia, 'Times New Roman', serif";
const SANS = "'DM Sans', 'Helvetica Neue', Arial, sans-serif";

function assertSafeUrl(url: string): string {
  const parsed = new URL(url);
  const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) {
    throw new Error('Email links must be https.');
  }
  return parsed.toString();
}

export function renderEmail(input: EmailLayoutInput): { html: string; text: string } {
  const url = input.action ? assertSafeUrl(input.action.url) : null;
  const e = escapeHtml;

  const paragraphs = input.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font-family:${SANS};font-size:16px;line-height:1.6;color:${COLORS.ink}">${e(p)}</p>`,
    )
    .join('');

  const button =
    input.action && url
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="background-color:${COLORS.burgundy};border-radius:2px">
<a href="${e(url)}" style="display:inline-block;padding:15px 28px;font-family:${SANS};font-size:15px;font-weight:600;letter-spacing:.03em;color:${COLORS.ivory};text-decoration:none">${e(input.action.label)}</a>
</td></tr></table>
<p style="margin:0 0 8px;font-family:${SANS};font-size:13px;line-height:1.5;color:${COLORS.muted}">${e(input.action.fallbackLabel)}</p>
<p style="margin:0 0 16px;font-family:${SANS};font-size:13px;line-height:1.5;word-break:break-all"><a href="${e(url)}" style="color:${COLORS.burgundy}">${e(url)}</a></p>`
      : '';

  const code = input.code
    ? `<p style="margin:8px 0 24px;font-family:${SERIF};font-size:40px;letter-spacing:.2em;color:${COLORS.burgundy}">${e(input.code)}</p>`
    : '';

  const html = `<!doctype html>
<html lang="${input.locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${e(input.heading)}</title></head>
<body style="margin:0;padding:0;background-color:${COLORS.ivory}">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${e(input.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${COLORS.ivory}"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 24px;font-family:${SERIF};font-size:30px;line-height:1;color:${COLORS.ink}">Mak<em style="color:${COLORS.burgundy}">tora</em></td></tr>
<tr><td style="background-color:${COLORS.paper};border:1px solid ${COLORS.hairline};padding:40px 36px">
<h1 style="margin:0 0 20px;font-family:${SERIF};font-size:36px;line-height:1.1;font-weight:400;color:${COLORS.ink}">${e(input.heading)}</h1>
${paragraphs}${code}${button}
</td></tr>
<tr><td style="padding:24px 4px 0;font-family:${SANS};font-size:12px;line-height:1.6;color:${COLORS.muted}">${e(input.footer)}<br><em style="font-family:${SERIF};font-size:15px">${e(input.tagline)}</em></td></tr>
</table>
</td></tr></table>
</body>
</html>`;

  const text = [
    input.heading,
    '',
    ...input.paragraphs.flatMap((p) => [p, '']),
    ...(input.code ? [input.code, ''] : []),
    ...(input.action && url ? [`${input.action.label}: ${url}`, ''] : []),
    '—',
    input.footer,
    input.tagline,
  ].join('\n');

  return { html, text };
}
