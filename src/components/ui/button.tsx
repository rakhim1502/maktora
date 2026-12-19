'use client';

import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';
import { buttonClasses, type ButtonSize, type ButtonVariant } from './button-styles';
import { Spinner } from './spinner';

/**
 * Both labels occupy the same grid cell, so the button keeps the width of the
 * wider one and never jumps when it switches to its loading label (E2).
 */
function ButtonContent({
  children,
  loading,
  loadingLabel,
}: {
  children: ReactNode;
  loading: boolean;
  loadingLabel?: ReactNode;
}) {
  if (loadingLabel === undefined) {
    return (
      <span className="inline-flex items-center gap-2.5">
        {loading ? <Spinner /> : null}
        {children}
      </span>
    );
  }
  return (
    <span className="grid">
      <span
        className={cn(
          'col-start-1 row-start-1 inline-flex items-center justify-center gap-2.5',
          loading && 'invisible',
        )}
        aria-hidden={loading || undefined}
      >
        {children}
      </span>
      <span
        className={cn(
          'col-start-1 row-start-1 inline-flex items-center justify-center gap-2.5',
          !loading && 'invisible',
        )}
        aria-hidden={!loading || undefined}
      >
        <Spinner />
        {loadingLabel}
      </span>
    </span>
  );
}

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  /** Shows the spinner and `loadingLabel`, sets aria-busy and blocks clicks. */
  loading?: boolean;
  /** Present-tense verb shown while loading, e.g. "Muhrlanmoqda…". */
  loadingLabel?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth,
  loading = false,
  loadingLabel,
  className,
  children,
  type = 'button',
  disabled,
  onClick,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses({ variant, size, fullWidth, className })}
      disabled={disabled}
      aria-busy={loading || undefined}
      // While loading, the button stays focusable (no focus loss) but inert.
      aria-disabled={loading || undefined}
      onClick={loading ? (event) => event.preventDefault() : onClick}
      {...props}
    >
      <ButtonContent loading={loading} loadingLabel={loadingLabel}>
        {children}
      </ButtonContent>
    </button>
  );
}
