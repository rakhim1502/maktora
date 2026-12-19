// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WAX_COLORS } from '@/components/envelope/tokens';
import { formatPrice, MAX_PHOTOS_PER_LETTER, PLANS } from '@/config/plans';
import {
  forgotPasswordSchema,
  PASSWORD_MAX_BYTES,
  registerSchema,
  signInSchema,
  toValidationCode,
} from '@/features/auth/schemas';
import { matchesQuery, normalizeForSearch } from '@/features/faq/search';
import {
  getActiveTemplates,
  getFeaturedTemplate,
  getRelatedTemplates,
  getTemplate,
  isTemplateSlug,
  TEMPLATES,
} from '@/features/templates/catalog';
import { parseFavourites } from '@/features/templates/favourites';
import { defaultWaxFor } from '@/features/templates/wax';
import { getContactEmail } from '@/lib/env';
import en from '@/i18n/messages/en.json';
import uz from '@/i18n/messages/uz.json';

/** First validation code Zod reports for `path`, or undefined. */
function codeFor(
  result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } },
  path: string,
) {
  return toValidationCode(result.error?.issues.find((i) => i.path[0] === path)?.message);
}

describe('template catalogue', () => {
  it('has unique slugs, and every template is translated in both languages', () => {
    const slugs = TEMPLATES.map((t) => t.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) {
      expect(uz.templates.items).toHaveProperty(slug);
      expect(en.templates.items).toHaveProperty(slug);
    }
  });

  it('has exactly one featured template, which is active', () => {
    expect(TEMPLATES.filter((t) => 'featured' in t && t.featured)).toHaveLength(1);
    expect(getFeaturedTemplate().isActive).toBe(true);
    expect(getFeaturedTemplate().slug).toBe('oq-ahd');
  });

  it('only resolves active, known slugs', () => {
    expect(isTemplateSlug('nokturn')).toBe(true);
    expect(isTemplateSlug('../etc/passwd')).toBe(false);
    expect(getTemplate('nope')).toBeUndefined();
    expect(getActiveTemplates().every((t) => t.isActive)).toBe(true);
  });

  it('ranks related templates by shared occasion, then tier, and never includes itself', () => {
    const related = getRelatedTemplates('zigir-maktub');
    expect(related).toHaveLength(3);
    expect(related.map((t) => t.slug)).not.toContain('zigir-maktub');
    // "Katta dasturxon" is the only other "thanks" template, so it comes first.
    expect(related[0]!.slug).toBe('katta-dasturxon');
    expect(getRelatedTemplates('nope')).toEqual([]);
    expect(getRelatedTemplates('oq-ahd', 10)).toHaveLength(getActiveTemplates().length - 1);
  });
});

describe('wax defaults', () => {
  it('uses the template’s own wax when it is an offered colour', () => {
    expect(defaultWaxFor({ ...getTemplate('nokturn')!.theme })).toBe(
      Object.entries(WAX_COLORS).find(([, hex]) => hex.toLowerCase() === '#b49a70')![0],
    );
  });

  it('falls back to burgundy for colours the picker does not offer', () => {
    expect(defaultWaxFor({ paper: '#fff', liner: '#000', seal: '#123456', monogram: 'X' })).toBe(
      'burgundy',
    );
  });
});

describe('favourites storage', () => {
  it('reads only string entries and survives corrupt storage', () => {
    expect(parseFavourites('')).toEqual([]);
    expect(parseFavourites('{not json')).toEqual([]);
    expect(parseFavourites('{"a":1}')).toEqual([]);
    expect(parseFavourites('["oq-ahd", 3, null, "nokturn"]')).toEqual(['oq-ahd', 'nokturn']);
  });
});

describe('plans', () => {
  it('has no invented prices: every price is unset until the owner provides it', () => {
    expect(PLANS.single.price).toBeNull();
    expect(PLANS.maktubdosh.prices).toEqual({ month: null, year: null });
    expect(PLANS.atelier.priceFrom).toBeNull();
  });

  it('formats a set price and returns null for an unset one', () => {
    expect(formatPrice(null, 'uz')).toBeNull();
    expect(formatPrice({ amount: 25000, currency: 'UZS' }, 'en')).toMatch(/25,000/);
    expect(formatPrice({ amount: 4.5, currency: 'USD' }, 'en')).toBe('$4.50');
  });

  it('derives the largest photo allowance from the plans', () => {
    expect(MAX_PHOTOS_PER_LETTER).toBe(
      Math.max(...Object.values(PLANS).map((p) => p.limits.photosPerLetter)),
    );
  });
});

describe('FAQ search', () => {
  const item = { q: 'Agar u javobni unutib qo‘ysa-chi?', a: 'Uch urinishdan so‘ng…' };

  it('folds every apostrophe variant to one form', () => {
    const forms = ["qo'ysa", 'qo‘ysa', 'qoʻysa', 'qo’ysa', 'qoʼysa', 'qo`ysa', 'qo´ysa'];
    const normalised = new Set(forms.map(normalizeForSearch));
    expect(normalised.size).toBe(1);
  });

  it('matches when every word appears, in any order and case', () => {
    expect(matchesQuery(item, "QO'YSA javobni")).toBe(true);
    expect(matchesQuery(item, 'urinishdan')).toBe(true);
    expect(matchesQuery(item, 'javobni pul')).toBe(false);
    expect(matchesQuery(item, '   ')).toBe(true);
  });
});

describe('auth schemas', () => {
  it('requires a well-formed email and trims it', () => {
    expect(codeFor(forgotPasswordSchema.safeParse({ email: '' }), 'email')).toBe('emailRequired');
    expect(codeFor(forgotPasswordSchema.safeParse({ email: 'amir@' }), 'email')).toBe(
      'emailInvalid',
    );
    const ok = forgotPasswordSchema.safeParse({ email: '  amir@example.com ' });
    expect(ok.success && ok.data.email).toBe('amir@example.com');
  });

  it('allows an empty password on sign-in (magic link)', () => {
    expect(signInSchema.safeParse({ email: 'amir@example.com', password: '' }).success).toBe(true);
  });

  it('enforces the new-password minimum and the 72-byte bcrypt limit in UTF-8 bytes', () => {
    const base = { name: 'Amir', email: 'amir@example.com' };
    expect(codeFor(registerSchema.safeParse({ ...base, password: 'qisqa' }), 'password')).toBe(
      'passwordTooShort',
    );
    // 36 two-byte letters = 72 bytes: allowed. 37 = 74 bytes: rejected, though only 37 characters.
    expect(registerSchema.safeParse({ ...base, password: 'ў'.repeat(36) }).success).toBe(true);
    expect(
      codeFor(registerSchema.safeParse({ ...base, password: 'ў'.repeat(37) }), 'password'),
    ).toBe('passwordTooLong');
    expect(PASSWORD_MAX_BYTES).toBe(72);
  });

  it('requires a name of reasonable length', () => {
    const base = { email: 'amir@example.com', password: 'yetarlicha-uzun' };
    expect(codeFor(registerSchema.safeParse({ ...base, name: '  ' }), 'name')).toBe('nameRequired');
    expect(codeFor(registerSchema.safeParse({ ...base, name: 'a'.repeat(81) }), 'name')).toBe(
      'nameTooLong',
    );
  });

  it('only turns known codes into validation codes', () => {
    expect(toValidationCode('emailInvalid')).toBe('emailInvalid');
    expect(toValidationCode('Invalid input')).toBeUndefined();
    expect(toValidationCode(undefined)).toBeUndefined();
  });
});

describe('contact email', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is null when unset or malformed, so no contact action renders', () => {
    vi.stubEnv('CONTACT_EMAIL', '');
    expect(getContactEmail()).toBeNull();
    vi.stubEnv('CONTACT_EMAIL', 'not-an-email');
    expect(getContactEmail()).toBeNull();
    vi.stubEnv('CONTACT_EMAIL', 'atelye@maktora.uz');
    expect(getContactEmail()).toBe('atelye@maktora.uz');
  });
});
