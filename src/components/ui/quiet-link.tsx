import type { ComponentProps } from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

export interface QuietLinkProps extends ComponentProps<typeof Link> {
  /** Append the design's "  →" arrow. */
  arrow?: boolean;
  /** Ivory text for dark (burgundy/ink) sections. */
  onDark?: boolean;
}

/**
 * "Sokin havola" (E2): text link whose underline draws in on hover.
 * Used for secondary navigation such as "See all →".
 */
export function QuietLink({
  arrow = false,
  onDark = false,
  className,
  children,
  ...props
}: QuietLinkProps) {
  return (
    <Link
      className={cn(
        // 44px tall target (E3); the underline is drawn just under the text.
        'inline-flex min-h-11 items-center link-underline text-[15px] font-medium',
        onDark ? 'text-ivory hover:text-ivory' : 'text-ink hover:text-ink',
        className,
      )}
      {...props}
    >
      {children}
      {arrow ? (
        <>
          {'  '}
          <span aria-hidden>→</span>
        </>
      ) : null}
    </Link>
  );
}
