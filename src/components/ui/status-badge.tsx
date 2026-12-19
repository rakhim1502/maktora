import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export type LetterStatusTone = 'scheduled' | 'opened' | 'delivered' | 'draft' | 'closed';

const tones: Record<LetterStatusTone, { badge: string; dot: string }> = {
  scheduled: { badge: 'bg-panel text-gold-ink', dot: 'bg-gold' },
  opened: { badge: 'bg-success-wash text-success', dot: 'bg-success' },
  delivered: { badge: 'bg-linen text-ink', dot: 'bg-ink' },
  draft: { badge: 'border border-burgundy bg-transparent text-burgundy', dot: 'bg-burgundy' },
  /** Revoked or expired link: quiet, nothing more will happen. */
  closed: { badge: 'border border-ink/25 bg-transparent text-ink-muted', dot: 'bg-ink-muted' },
};

/**
 * Letter status badge (E2 "Holat"). The dot is decorative; the text carries
 * the meaning, so status never relies on colour alone.
 */
export function StatusBadge({
  tone,
  children,
  className,
}: {
  tone: LetterStatusTone;
  children: ReactNode;
  className?: string;
}) {
  const style = tones[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-[7px] rounded-xs px-2.5 py-[5px] text-[12px] leading-none whitespace-nowrap',
        style.badge,
        className,
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', style.dot)} />
      {children}
    </span>
  );
}
