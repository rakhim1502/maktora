/**
 * FAQ search helpers. Pure functions, unit-tested.
 *
 * Uzbek is typed with many apostrophe look-alikes: o‘ (U+2018), oʻ (U+02BB),
 * o' (ASCII), o` (backtick), o’ (U+2019). Users mix them freely, so both the
 * query and the text are folded to one form before comparing.
 */

const APOSTROPHES = /[‘’ʻʼ'`´]/g;

export function normalizeForSearch(text: string): string {
  return text
    .toLocaleLowerCase()
    .normalize('NFC')
    .replace(APOSTROPHES, "'")
    .replace(/[«»“”"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SearchableItem {
  q: string;
  a: string;
}

/**
 * True when every word of the query appears in the question or the answer.
 * An empty query matches everything.
 */
export function matchesQuery(item: SearchableItem, query: string): boolean {
  const words = normalizeForSearch(query).split(' ').filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalizeForSearch(`${item.q} ${item.a}`);
  return words.every((word) => haystack.includes(word));
}
