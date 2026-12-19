'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type {
  ReactionKey,
  RecipientEventType,
  RecipientEventValue,
} from '@/features/recipient/model';

/**
 * What the ceremony may ask of the outside world. The live letter page wires
 * these to the recipient Server Actions; the studio's preview (S08) wires
 * them to the draft, so the same screens show exactly what the recipient
 * will see without recording anything or sending a reply.
 */
export interface CeremonyServices {
  mode: 'live' | 'preview';
  /** The sender is looking at their own letter: nothing is recorded, replies are off. */
  isOwner: boolean;
  /** In preview mode, what the reply form says instead of sending (default: "preview"). */
  previewNote?: string;
  /** Called once, when the words are first shown (seal broken or "read without ceremony"). */
  open(): void;
  event(type: RecipientEventType, value?: RecipientEventValue): void;
  react(input: {
    reaction: ReactionKey;
    message: string;
  }): Promise<'ok' | 'error' | 'rateLimited' | 'owner'>;
  /** Short-lived links to the letter's media, by id; null if they could not be fetched. */
  mediaUrls(): Promise<Record<string, string> | null>;
}

const ServicesContext = createContext<CeremonyServices | null>(null);

export function CeremonyServicesProvider({
  value,
  children,
}: {
  value: CeremonyServices;
  children: ReactNode;
}) {
  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>;
}

export function useCeremonyServices(): CeremonyServices {
  const value = useContext(ServicesContext);
  if (!value) throw new Error('useCeremonyServices must be used inside CeremonyServicesProvider');
  return value;
}
