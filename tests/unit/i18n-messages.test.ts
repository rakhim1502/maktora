import { describe, expect, it } from 'vitest';
import en from '@/i18n/messages/en.json';
import uz from '@/i18n/messages/uz.json';
import { defaultLocale, isLocale, locales, routing } from '@/i18n/routing';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out[path] = value;
    else Object.assign(out, flatten(value, path));
  }
  return out;
}

const flatUz = flatten(uz as Tree);
const flatEn = flatten(en as Tree);

/**
 * ICU arguments and rich-text tags used in a message. An argument is `{name}`
 * or the head of `{part, select, …}`; the words inside select/plural branches
 * (`morning {Xayrli tong}`) are translations, not arguments, and may differ.
 */
function placeholders(message: string): string[] {
  const args = [...message.matchAll(/\{\s*(\w+)\s*(?=[,}])/g)].map((m) => `{${m[1]}}`);
  const tags = [...message.matchAll(/<(\w+)>/g)].map((m) => `<${m[1]}>`);
  return [...new Set([...args, ...tags])].sort();
}

describe('i18n routing', () => {
  it('has Uzbek as the default and English as the second locale', () => {
    expect(locales).toEqual(['uz', 'en']);
    expect(defaultLocale).toBe('uz');
    expect(routing.defaultLocale).toBe('uz');
    expect(routing.localePrefix).toBe('as-needed');
  });

  it('validates locale strings', () => {
    expect(isLocale('uz')).toBe(true);
    expect(isLocale('en')).toBe(true);
    expect(isLocale('ru')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});

describe('message catalogues', () => {
  it('have exactly the same keys in Uzbek and English', () => {
    expect(Object.keys(flatEn).sort()).toEqual(Object.keys(flatUz).sort());
  });

  it('have no empty messages', () => {
    for (const [key, value] of [...Object.entries(flatUz), ...Object.entries(flatEn)]) {
      expect(value.trim(), key).not.toBe('');
    }
  });

  it('use the same placeholders and rich-text tags in both languages', () => {
    for (const key of Object.keys(flatUz)) {
      expect(placeholders(flatEn[key] ?? ''), key).toEqual(placeholders(flatUz[key] ?? ''));
    }
  });

  it('never mention the old working name', () => {
    for (const [key, value] of [...Object.entries(flatUz), ...Object.entries(flatEn)]) {
      expect(value, key).not.toMatch(/secret\s*link/i);
    }
  });

  it('follow the design orthography for Uzbek apostrophes', () => {
    // o‘ / g‘ use U+2018 and the tutuq belgisi uses U+2019, as in the design.
    // ASCII ' and ` and the modifier letter ʻ (U+02BB) would render inconsistently.
    for (const [key, value] of Object.entries(flatUz)) {
      expect(value, key).not.toMatch(/['`ʻʼ]/);
      expect(value, key).not.toMatch(/[oOgG]’/); // o’ / g’ must be o‘ / g‘
    }
  });
});
