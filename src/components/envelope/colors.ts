/**
 * Colour helpers for stationery (wax seals, envelopes).
 * Ported 1:1 from design-reference/WaxSeal.dc.html and Envelope.dc.html.
 */

export type Rgb = readonly [number, number, number];

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isHexColor(value: string): boolean {
  return HEX_RE.test(value.trim());
}

export function hexToRgb(hex: string): Rgb {
  const match = HEX_RE.exec(hex.trim());
  if (!match?.[1]) throw new Error(`Invalid hex colour: ${hex}`);
  const raw = match[1];
  const full = raw.length === 3 ? [...raw].map((c) => c + c).join('') : raw;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Moves each channel `weight` of the way toward `target` (0 = black, 255 = white). */
export function mixChannel(rgb: Rgb, target: number, weight: number): string {
  return (
    '#' +
    rgb
      .map((c) =>
        Math.round(c + (target - c) * weight)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export interface WaxTones {
  base: string;
  /** Highlight side of the radial gradient. */
  light: string;
  /** Raised monogram face. */
  hi: string;
  /** Shadow side, rings and monogram shadow. */
  dark: string;
}

/** Same weights as the design: light 32% → white, hi 50% → white, dark 38% → black. */
export function waxTones(base: string): WaxTones {
  const rgb = hexToRgb(base);
  return {
    base: base.startsWith('#') ? base : `#${base}`,
    light: mixChannel(rgb, 255, 0.32),
    hi: mixChannel(rgb, 255, 0.5),
    dark: mixChannel(rgb, 0, 0.38),
  };
}

/** WCAG relative luminance (0 = black, 1 = white). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Dark papers (Nokturn #2F2A27, Tun ahdi #3A2A2E, ink #292522) take the soft
 * gold script ink; light papers take burgundy — as in the design.
 */
export function isDarkPaper(hex: string): boolean {
  return relativeLuminance(hex) < 0.18;
}

/** Monogram: at most two user-perceived characters (emoji-safe). */
export function normalizeMonogram(input: string | undefined, fallback = 'M'): string {
  const trimmed = (input ?? '').trim();
  const chars = Array.from(trimmed.length > 0 ? trimmed : fallback);
  return chars.slice(0, 2).join('');
}
