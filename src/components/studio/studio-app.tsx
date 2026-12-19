'use client';

import type { ReactNode } from 'react';
import type { PlanLimits } from '@/config/plans';
import type { StudioAuthor, StudioDraft } from '@/features/letters/model';
import { serverPersistence } from './server-persistence';
import { StudioChrome } from './studio-chrome';
import { StudioProvider } from './studio-provider';

/**
 * The studio as the app mounts it: the provider with Server Actions as its
 * persistence (functions cannot be passed from the server layout, so they
 * are imported here), and the chrome around the current step.
 */
export function StudioApp({
  draft,
  author,
  limits,
  canPublish,
  children,
}: {
  draft: StudioDraft;
  author: StudioAuthor;
  limits: PlanLimits | null;
  canPublish: boolean;
  children: ReactNode;
}) {
  return (
    <StudioProvider
      key={draft.id}
      initial={draft}
      author={author}
      limits={limits}
      canPublish={canPublish}
      persistence={serverPersistence}
    >
      <StudioChrome base={`/create/${draft.id}`}>{children}</StudioChrome>
    </StudioProvider>
  );
}
