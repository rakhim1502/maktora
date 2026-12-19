import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export type InlineMessageTone = 'warning' | 'error' | 'success';

const tones: Record<InlineMessageTone, string> = {
  warning: 'border-warning-line bg-warning-wash text-ink',
  error: 'border-error bg-error-wash text-error',
  success: 'border-success bg-success-wash text-success',
};

export interface InlineMessageProps {
  tone: InlineMessageTone;
  children: ReactNode;
  /** Optional recovery action, e.g. a "Fix" link or a "Compress and retry" button. */
  action?: ReactNode;
  className?: string;
}

/**
 * Inline message (E2 "Qator ichidagi xabarlar"): quiet, clear, recoverable.
 * Errors use role="alert" (announced immediately), the others role="status".
 */
export function InlineMessage({ tone, children, action, className }: InlineMessageProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border px-3.5 py-3 text-[13px] leading-snug',
        tones[tone],
        className,
      )}
    >
      <span>{children}</span>
      {action ? <span className="shrink-0">{action}</span> : null}
    </div>
  );
}
