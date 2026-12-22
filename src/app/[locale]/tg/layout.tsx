import type { ReactNode } from 'react';
import { ClientMessages } from '@/i18n/client-messages';

export default function MiniAppLayout({ children }: { children: ReactNode }) {
  return <ClientMessages group="miniApp">{children}</ClientMessages>;
}
