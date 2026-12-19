import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * Recipient screen frame (E5): designed at 390×844 for phones opened from chat
 * apps; on larger screens the same column centres at 480px over its ground.
 *
 * Uses dynamic viewport height so mobile browser chrome never clips the
 * primary action at the bottom of the screen.
 */
export function RecipientFrame({
  children,
  tone = 'ivory',
  className,
}: {
  children: ReactNode;
  /** Ground colour: ivory screens, or ink for the night screens (C1, C7, C8, C9). */
  tone?: 'ivory' | 'ink';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex min-h-dvh w-full justify-center grain',
        tone === 'ink' ? 'on-dark bg-ink text-ivory' : 'bg-ivory text-ink',
      )}
    >
      <div
        className={cn(
          'flex min-h-dvh w-full max-w-[480px] flex-col px-6 pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]',
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
