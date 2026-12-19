/**
 * How a recipient's name is written on the envelope and in titles.
 *
 * Uzbek uses the dative suffix (Leyla → Leylaga), which assimilates after k
 * and q (Malik → Malikka, Farhod → Farhodga, Tohirbek → Tohirbekka,
 * Oqbuloq → Oqbuloqqa). English writes "For Leyla".
 */
export function dative(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return trimmed;
  const last = trimmed.slice(-1).toLowerCase();
  // A name that already ends in a non-letter (an initial "Dr.", an emoji) is left alone.
  if (!/\p{L}/u.test(last)) return trimmed;
  if (last === 'k') return `${trimmed}ka`;
  if (last === 'q') return `${trimmed}qa`;
  return `${trimmed}ga`;
}
