import type { ReactNode } from 'react';
import { Envelope } from '@/components/envelope';
import { cn } from '@/lib/utils/cn';

export interface EmptyStateProps {
  title: ReactNode;
  /** Say what will appear here. */
  body?: ReactNode;
  /** Offer exactly one action. */
  action?: ReactNode;
  className?: string;
}

/**
 * Empty state (E2): dashed frame, a small unsealed envelope, a serif title,
 * one line of explanation and a single action.
 */
export function EmptyState({ title, body, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2.5 border border-dashed border-ink/30 px-4 py-7 text-center',
        className,
      )}
    >
      <div className="w-24">
        <Envelope showSeal={false} label={null} />
      </div>
      <p className="m-0 font-serif text-[22px] leading-tight">{title}</p>
      {body ? (
        <p className="m-0 max-w-[42ch] text-[13px] leading-normal text-ink-muted">{body}</p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
