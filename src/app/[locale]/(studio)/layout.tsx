import type { ReactNode } from 'react';
import { ClientMessages } from '@/i18n/client-messages';

/** Sends the browser only the messages this part of the site uses (i18n/client-messages.tsx). */
export default function StudioMessagesLayout({ children }: { children: ReactNode }) {
  return <ClientMessages group="studio">{children}</ClientMessages>;
}
