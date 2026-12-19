'use client';

import { useTranslations } from 'next-intl';
import type { StudioCityId } from '@/features/letters/zones';
import type { RecipientLetter } from '@/features/recipient/model';

/** Where the letter was written: the city of the sender's clock ("Toshkent"). */
export function usePlace(letter: Pick<RecipientLetter, 'placeId' | 'placeFallback'>): string {
  const t = useTranslations('studio.cities');
  return letter.placeId ? t(letter.placeId as StudioCityId) : letter.placeFallback;
}
