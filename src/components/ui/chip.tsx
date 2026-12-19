'use client';

import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils/cn';

export interface ChipProps extends Omit<ComponentProps<'button'>, 'type'> {
  /** Selected state, exposed as aria-pressed. */
  pressed: boolean;
  /**
   * `reaction` — E2 pill chip (C10 reactions): selected is burgundy.
   * `filter` — A3 collection filter: 2px corners, selected is filled ink.
   */
  variant?: 'reaction' | 'filter';
  /** Dark recipient screens use an ivory outline instead of ink. */
  onDark?: boolean;
}

/**
 * Toggle chip, 44px tall. The pressed state is exposed to assistive tech and
 * shown by fill, never by colour alone.
 */
export function Chip({
  pressed,
  variant = 'reaction',
  onDark = false,
  className,
  children,
  ...props
}: ChipProps) {
  const selected =
    variant === 'filter'
      ? 'border-ink bg-ink text-ivory'
      : 'border-burgundy bg-burgundy text-ivory';
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        'inline-flex min-h-11 cursor-pointer items-center border font-sans text-[14px]',
        'transition-[background-color,border-color,color] duration-250 ease-paper',
        variant === 'filter' ? 'rounded-xs px-[18px]' : 'rounded-pill px-4',
        pressed
          ? selected
          : onDark
            ? 'border-ivory/40 bg-transparent text-ivory hover:border-ivory'
            : 'border-ink/25 bg-transparent text-ink hover:border-ink',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
