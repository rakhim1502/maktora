/**
 * Cities offered for a scheduled opening (S07 "Kimning vaqti bo‘yicha"),
 * each with its IANA zone. Names come from the `studio.cities` messages;
 * a zone outside this list is named from its IANA id ("Asia/Bishkek" →
 * "Bishkek").
 */
export const STUDIO_CITIES = [
  { id: 'tashkent', zone: 'Asia/Tashkent' },
  { id: 'samarkand', zone: 'Asia/Samarkand' },
  { id: 'almaty', zone: 'Asia/Almaty' },
  { id: 'bishkek', zone: 'Asia/Bishkek' },
  { id: 'dushanbe', zone: 'Asia/Dushanbe' },
  { id: 'baku', zone: 'Asia/Baku' },
  { id: 'dubai', zone: 'Asia/Dubai' },
  { id: 'istanbul', zone: 'Europe/Istanbul' },
  { id: 'moscow', zone: 'Europe/Moscow' },
  { id: 'kyiv', zone: 'Europe/Kyiv' },
  { id: 'warsaw', zone: 'Europe/Warsaw' },
  { id: 'berlin', zone: 'Europe/Berlin' },
  { id: 'paris', zone: 'Europe/Paris' },
  { id: 'london', zone: 'Europe/London' },
  { id: 'newYork', zone: 'America/New_York' },
  { id: 'chicago', zone: 'America/Chicago' },
  { id: 'losAngeles', zone: 'America/Los_Angeles' },
  { id: 'toronto', zone: 'America/Toronto' },
  { id: 'delhi', zone: 'Asia/Kolkata' },
  { id: 'beijing', zone: 'Asia/Shanghai' },
  { id: 'seoul', zone: 'Asia/Seoul' },
  { id: 'tokyo', zone: 'Asia/Tokyo' },
  { id: 'sydney', zone: 'Australia/Sydney' },
] as const;

export type StudioCityId = (typeof STUDIO_CITIES)[number]['id'];

export function cityForZone(zone: string): StudioCityId | null {
  return STUDIO_CITIES.find((c) => c.zone === zone)?.id ?? null;
}

/** "America/New_York" → "New York": the fallback name for an unlisted zone. */
export function zoneFallbackName(zone: string): string {
  return (zone.split('/').pop() ?? zone).replace(/_/g, ' ');
}
