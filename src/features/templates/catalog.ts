/**
 * Template catalogue — the single source of truth for Maktora's stationery
 * sets (design-reference/Collection.dc.html, audit §2.5).
 *
 * Visual data only: every human-readable string (name, tags, notes, specs)
 * lives in the i18n catalogues under `templates.items.<slug>`. Phase 3 seeds
 * the `templates` table from this list, so the slug is a stable identifier
 * and must never be renamed once letters reference it.
 */

/** Occasions a template is written for. Used by the collection filter. */
export const TEMPLATE_OCCASIONS = [
  'anniversary',
  'birthday',
  'distance',
  'thanks',
  'apology',
  'just',
  'arrival',
  'proposal',
] as const;
export type TemplateOccasion = (typeof TEMPLATE_OCCASIONS)[number];

/**
 * `included` templates come with every plan; `atelier` templates are the
 * Atelye papers (Maktubdosh subscription, or a single letter at its price).
 */
export type TemplateTier = 'included' | 'atelier';

/** Opening ceremonies offered by the studio (S05 "Ochilish"). */
export const OPENING_STYLES = ['twoFolds', 'oneFold', 'ribbon'] as const;
export type OpeningStyle = (typeof OPENING_STYLES)[number];

export interface TemplateTheme {
  paper: string;
  liner: string;
  seal: string;
  monogram: string;
}

export interface TemplateDefinition {
  slug: string;
  occasions: readonly TemplateOccasion[];
  tier: TemplateTier;
  theme: TemplateTheme;
  opening: OpeningStyle;
  /** Inactive templates stay readable for existing letters but leave the collection. */
  isActive: boolean;
  /** Featured as the "Atelye tanlovi" on the collection page. */
  featured?: boolean;
}

export const TEMPLATES = [
  {
    slug: 'oq-ahd',
    occasions: ['anniversary'],
    tier: 'atelier',
    theme: { paper: '#F1EADF', liner: '#642B3B', seal: '#642B3B', monogram: 'V' },
    opening: 'twoFolds',
    isActive: true,
    featured: true,
  },
  {
    slug: 'nokturn',
    occasions: ['distance'],
    tier: 'included',
    theme: { paper: '#2F2A27', liner: '#B49A70', seal: '#B49A70', monogram: 'N' },
    opening: 'oneFold',
    isActive: true,
  },
  {
    slug: 'atirgul-albomi',
    occasions: ['birthday'],
    tier: 'included',
    theme: { paper: '#E8D6D0', liner: '#642B3B', seal: '#7A2E40', monogram: 'R' },
    opening: 'twoFolds',
    isActive: true,
  },
  {
    slug: 'zigir-maktub',
    occasions: ['thanks', 'apology'],
    tier: 'included',
    theme: { paper: '#E7E0D5', liner: '#292522', seal: '#292522', monogram: 'T' },
    opening: 'oneFold',
    isActive: true,
  },
  {
    slug: 'tun-ahdi',
    occasions: ['anniversary'],
    tier: 'atelier',
    theme: { paper: '#3A2A2E', liner: '#D9C29A', seal: '#B49A70', monogram: 'M' },
    opening: 'twoFolds',
    isActive: true,
  },
  {
    slug: 'ilk-qor',
    occasions: ['just'],
    tier: 'included',
    theme: { paper: '#F7F4EE', liner: '#B49A70', seal: '#B49A70', monogram: 'F' },
    opening: 'oneFold',
    isActive: true,
  },
  {
    slug: 'kichkintoy',
    occasions: ['arrival'],
    tier: 'atelier',
    theme: { paper: '#EFE3DC', liner: '#B49A70', seal: '#B49A70', monogram: 'A' },
    opening: 'ribbon',
    isActive: true,
  },
  {
    slug: 'katta-dasturxon',
    occasions: ['thanks'],
    tier: 'included',
    theme: { paper: '#DCC7C1', liner: '#292522', seal: '#642B3B', monogram: 'L' },
    opening: 'twoFolds',
    isActive: true,
  },
] as const satisfies readonly TemplateDefinition[];

export type TemplateSlug = (typeof TEMPLATES)[number]['slug'];

/** Templates shown in the collection, in catalogue order (newest first). */
export function getActiveTemplates(): TemplateDefinition[] {
  return TEMPLATES.filter((t) => t.isActive);
}

export function isTemplateSlug(value: string): value is TemplateSlug {
  return TEMPLATES.some((t) => t.slug === value);
}

export function getTemplate(slug: string): TemplateDefinition | undefined {
  return TEMPLATES.find((t) => t.slug === slug && t.isActive);
}

export function getFeaturedTemplate(): TemplateDefinition {
  const active = getActiveTemplates();
  // The catalogue always has an active template; the fallback keeps types honest.
  return active.find((t) => t.featured) ?? active[0]!;
}

/**
 * "Bunga mos keladi": templates sharing an occasion first, then the same tier,
 * then catalogue order. Never includes the template itself.
 */
export function getRelatedTemplates(slug: string, limit = 3): TemplateDefinition[] {
  const current = getTemplate(slug);
  if (!current) return [];
  const score = (t: TemplateDefinition) =>
    (t.occasions.some((o) => current.occasions.includes(o)) ? 2 : 0) +
    (t.tier === current.tier ? 1 : 0);
  return getActiveTemplates()
    .filter((t) => t.slug !== slug)
    .map((t, index) => ({ t, index, s: score(t) }))
    .sort((a, b) => b.s - a.s || a.index - b.index)
    .slice(0, limit)
    .map(({ t }) => t);
}
