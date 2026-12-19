'use client';

import { useLocale, useTranslations } from 'next-intl';
import { dative } from '@/features/letters/names';
import { useStudio } from './studio-provider';

/**
 * The recipient's name as the studio writes it: `name` plain ("Leyla"),
 * `to` for "to Leyla" phrases (Uzbek dative "Leylaga", English plain), the
 * envelope's handwritten addressee ("Leylaga" / "For Leyla") and the draft's
 * title ("Leylaga xat" / "Letter to Leyla").
 */
export function useLetterNames() {
  const { draft, author } = useStudio();
  const locale = useLocale();
  const t = useTranslations('studio');
  const name = draft.recipientName?.trim() || null;
  const to = name ? (locale === 'uz' ? dative(name) : name) : null;
  const sender = draft.senderName?.trim() || author.displayName?.trim() || null;
  return {
    name,
    to,
    sender,
    addressee: to ? t('addressee', { to }) : undefined,
    title: to ? t('titleFor', { to }) : t('titleNew'),
  };
}
