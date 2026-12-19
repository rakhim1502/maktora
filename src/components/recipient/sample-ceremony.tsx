'use client';

import { useMemo } from 'react';
import type { RecipientLetter } from '@/features/recipient/model';
import { Ceremony } from './ceremony';
import type { CeremonyServices } from './services';

/**
 * The designed sample letter (/letter/sample): the real ceremony with
 * services that record nothing and send nothing. It is labelled as a sample
 * on its signature screen and in its page title.
 */
export function SampleCeremony({ letter, note }: { letter: RecipientLetter; note: string }) {
  const services = useMemo<CeremonyServices>(
    () => ({
      mode: 'preview',
      isOwner: false,
      previewNote: note,
      open: () => undefined,
      event: () => undefined,
      react: async () => 'error',
      mediaUrls: async () => ({}),
    }),
    [note],
  );
  return <Ceremony letter={letter} services={services} />;
}
