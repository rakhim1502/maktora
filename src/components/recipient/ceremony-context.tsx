'use client';

import { useLocale, useTranslations } from 'next-intl';
import { createContext, useContext } from 'react';
import { dative } from '@/features/letters/names';
import type { RecipientCover, RecipientLetter } from '@/features/recipient/model';
import type { CeremonySound } from './use-ceremony-sound';

export const STAGES = [
  'arrival',
  'envelope',
  'seal',
  'opening',
  'unfold',
  'message',
  'gallery',
  'voice',
  'surprise',
  'signature',
] as const;
export type Stage = (typeof STAGES)[number];

/**
 * The stages this letter has, in order. Photos, voice/film and the surprise
 * appear only when the letter has them. A surprise set to open "after the
 * letter" comes straight after the words; otherwise it waits until after the
 * photos (and voice), just before the signature.
 */
export function stagesFor(letter: Pick<RecipientLetter, 'media' | 'surprise'>): Stage[] {
  const hasPhotos = letter.media.some((m) => m.type === 'photo');
  const hasVoice = letter.media.some((m) => m.type === 'audio' || m.type === 'video');
  const surpriseFirst = letter.surprise?.reveal === 'after_letter';
  const stages: Stage[] = ['arrival', 'envelope', 'seal', 'opening', 'unfold', 'message'];
  if (letter.surprise && surpriseFirst) stages.push('surprise');
  if (hasPhotos) stages.push('gallery');
  if (hasVoice) stages.push('voice');
  if (letter.surprise && !surpriseFirst) stages.push('surprise');
  stages.push('signature');
  return stages;
}

export interface CeremonyState {
  letter: RecipientLetter;
  stages: Stage[];
  stage: Stage;
  /** This is the first time the current stage is shown in this visit. */
  firstVisit: boolean;
  go(stage: Stage): void;
  next(): void;
  back(): void;
  /** The seal has been broken (or the ceremony skipped) in this visit. */
  markOpened(): void;
  sound: { enabled: boolean; setEnabled(on: boolean): void; play(sound: CeremonySound): void };
  reducedMotion: boolean;
  /** Letter text size, C6 "Aa". */
  largeText: boolean;
  setLargeText(on: boolean): void;
}

const CeremonyContext = createContext<CeremonyState | null>(null);
export const CeremonyProvider = CeremonyContext.Provider;

export function useCeremony(): CeremonyState {
  const value = useContext(CeremonyContext);
  if (!value) throw new Error('useCeremony must be used inside the ceremony');
  return value;
}

/** Names as the screens say them: "Leylaga, Amirdan" / "For Leyla, from Amir". */
export function useRecipientNames(cover: RecipientCover) {
  const locale = useLocale();
  const t = useTranslations('recipient.common');
  const recipient = cover.recipientName;
  const sender = cover.senderName;
  const to = locale === 'uz' ? dative(recipient) : recipient;
  /** The sender in the dative, for "Amirga javob yuboring" / "Reply to Amir". */
  const toSender = locale === 'uz' ? dative(sender) : sender;
  return {
    recipient,
    sender,
    to,
    toSender,
    from: sender ? t('from', { sender }) : '',
    line:
      sender && recipient ? t('line', { to, sender }) : to || (sender ? t('from', { sender }) : ''),
  };
}
