'use client';

import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';
import { controlClasses } from './field';

export interface PasswordFieldProps extends Omit<ComponentProps<'input'>, 'id' | 'type'> {
  id?: string;
  label: ReactNode;
  /** Shown at the end of the label row, e.g. "Unutdingizmi?" link. */
  labelAside?: ReactNode;
  help?: ReactNode;
  error?: ReactNode;
  /** Visible text and accessible names for the reveal toggle. */
  showText: string;
  hideText: string;
  showLabel: string;
  hideLabel: string;
}

/**
 * Password input with a reveal toggle (A7). The toggle is a real 44px button
 * inside the field; its accessible name says what it will do.
 */
export function PasswordField({
  id: idProp,
  label,
  labelAside,
  help,
  error,
  showText,
  hideText,
  showLabel,
  hideLabel,
  className,
  ...props
}: PasswordFieldProps) {
  const autoId = useId();
  const id = idProp ?? `password-${autoId}`;
  const helpId = `${id}-help`;
  const messageId = `${id}-message`;
  const [visible, setVisible] = useState(false);
  const describedBy = [error && messageId, help && helpId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium text-ink">
          {label}
        </label>
        {labelAside}
      </div>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          className={cn(controlClasses, 'min-h-[52px] pr-16', className)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? hideLabel : showLabel}
          aria-controls={id}
          className="absolute top-1 right-1 inline-flex h-11 min-w-14 cursor-pointer items-center justify-center rounded-xs border-0 bg-transparent px-2 font-sans text-[13px] text-burgundy hover:text-burgundy-deep"
        >
          {visible ? hideText : showText}
        </button>
      </div>
      {error ? (
        <p id={messageId} role="alert" className="m-0 text-[13px] leading-snug text-error">
          {error}
        </p>
      ) : null}
      {help ? (
        <p id={helpId} className="m-0 text-[12px] leading-snug text-ink-muted">
          {help}
        </p>
      ) : null}
    </div>
  );
}
