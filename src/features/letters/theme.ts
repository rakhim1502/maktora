import { z } from 'zod';
import {
  DEFAULT_MONOGRAM,
  LINER_COLORS,
  PAPER_COLORS,
  WAX_COLORS,
} from '@/components/envelope/tokens';
import {
  OPENING_STYLES,
  TEMPLATES,
  type OpeningStyle,
  type TemplateDefinition,
} from '@/features/templates/catalog';

/**
 * A letter's stationery (S05): its base template plus the sender's changes.
 * Changes are stored as palette KEYS, never free colours, so a letter can only
 * ever use the design's papers, liners and waxes.
 */
export type PaperKey = keyof typeof PAPER_COLORS;
export type LinerKey = keyof typeof LINER_COLORS;
export type WaxColorKey = keyof typeof WAX_COLORS;

const keysOf = <T extends Record<string, string>>(o: T) =>
  Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

export const PAPER_KEYS = keysOf(PAPER_COLORS);
export const LINER_KEYS = keysOf(LINER_COLORS);
export const WAX_COLOR_KEYS = keysOf(WAX_COLORS);

/** One or two letters, any script (Latin, Cyrillic…), stamped into the wax. */
export const monogramSchema = z
  .string()
  .trim()
  .transform((value) => value.toLocaleUpperCase().slice(0, 2))
  .pipe(z.string().regex(/^\p{L}{1,2}$/u));

export const themeOverridesSchema = z
  .object({
    paper: z.enum(PAPER_KEYS).optional(),
    liner: z.enum(LINER_KEYS).optional(),
    wax: z.enum(WAX_COLOR_KEYS).optional(),
    monogram: monogramSchema.optional(),
    opening: z.enum(OPENING_STYLES).optional(),
  })
  .strict();

export type ThemeOverrides = z.infer<typeof themeOverridesSchema>;

export interface LetterTheme {
  paper: PaperKey;
  liner: LinerKey;
  wax: WaxColorKey;
  monogram: string;
  opening: OpeningStyle;
}

export interface ResolvedTheme extends LetterTheme {
  colors: { paper: string; liner: string; seal: string };
}

function keyFor<T extends Record<string, string>>(
  palette: T,
  hex: string,
  fallback: keyof T,
): keyof T {
  const match = (Object.keys(palette) as (keyof T)[]).find(
    (key) => palette[key]!.toLowerCase() === hex.toLowerCase(),
  );
  return match ?? fallback;
}

export const DEFAULT_TEMPLATE_SLUG = 'oq-ahd';

export function templateBySlug(slug: string | null | undefined): TemplateDefinition {
  return (
    TEMPLATES.find((t) => t.slug === slug) ??
    TEMPLATES.find((t) => t.slug === DEFAULT_TEMPLATE_SLUG)!
  );
}

/** The template's own stationery, as palette keys. */
export function templateTheme(template: TemplateDefinition): LetterTheme {
  return {
    paper: keyFor(PAPER_COLORS, template.theme.paper, 'ivory'),
    liner: keyFor(LINER_COLORS, template.theme.liner, 'burgundy'),
    wax: keyFor(WAX_COLORS, template.theme.seal, 'burgundy'),
    monogram: template.theme.monogram || DEFAULT_MONOGRAM,
    opening: template.opening,
  };
}

/** Stored overrides, tolerating anything malformed (it is simply ignored). */
export function parseThemeOverrides(value: unknown): ThemeOverrides {
  if (typeof value !== 'object' || value === null) return {};
  const out: ThemeOverrides = {};
  for (const [key, schema] of Object.entries(themeOverridesSchema.shape)) {
    const parsed = schema.safeParse((value as Record<string, unknown>)[key]);
    if (parsed.success && parsed.data !== undefined) Object.assign(out, { [key]: parsed.data });
  }
  return out;
}

/**
 * The letter's stationery. With no monogram chosen, the seal carries the
 * recipient's initial, as in the design ("L" for Leyla), else the template's.
 */
export function resolveTheme(
  templateSlug: string | null | undefined,
  overrides: ThemeOverrides,
  recipientName?: string | null,
): ResolvedTheme {
  const base = templateTheme(templateBySlug(templateSlug));
  const initial = recipientName?.trim().match(/\p{L}/u)?.[0]?.toLocaleUpperCase();
  const theme: LetterTheme = {
    paper: overrides.paper ?? base.paper,
    liner: overrides.liner ?? base.liner,
    wax: overrides.wax ?? base.wax,
    monogram: overrides.monogram ?? initial ?? base.monogram,
    opening: overrides.opening ?? base.opening,
  };
  return {
    ...theme,
    colors: {
      paper: PAPER_COLORS[theme.paper],
      liner: LINER_COLORS[theme.liner],
      seal: WAX_COLORS[theme.wax],
    },
  };
}
