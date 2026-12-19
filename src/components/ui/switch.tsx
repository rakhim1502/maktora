'use client';

import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  name?: string;
  className?: string;
}

/**
 * On/off switch (E2 "Kalitlar"): 52×30 track, 24px thumb.
 * A real <button role="switch"> with aria-checked; the visible label is its name.
 */
export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
  name,
  className,
}: SwitchProps) {
  const id = useId();
  const buttonId = `${id}-switch`;
  const descriptionId = `${id}-description`;
  return (
    <div className={cn('flex items-start gap-3.5', className)}>
      {/* The button is a 44px hit area (E3); the drawn track stays 52×30. */}
      <button
        id={buttonId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? descriptionId : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className="group -my-[7px] flex h-11 shrink-0 cursor-pointer items-center rounded-full focus-visible:outline-offset-0 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          aria-hidden
          className={cn(
            'flex h-[30px] w-[52px] items-center rounded-full p-[3px]',
            'transition-colors duration-[250ms] ease-paper',
            checked ? 'bg-burgundy' : 'bg-ink/25',
          )}
        >
          <span
            className={cn(
              'size-6 rounded-full bg-ivory shadow-[0_1px_2px_rgb(41_37_34/0.25)]',
              'transition-transform duration-[250ms] ease-paper',
              checked ? 'translate-x-[22px]' : 'translate-x-0',
            )}
          />
        </span>
      </button>
      {/* Hidden input keeps the value in native form submissions. */}
      {name ? <input type="hidden" name={name} value={checked ? 'on' : 'off'} /> : null}
      <div className="flex min-h-[30px] flex-col justify-center gap-0.5">
        {/* A <label> names the switch and toggles it when clicked. */}
        <label htmlFor={buttonId} className="cursor-pointer text-[14px] leading-snug text-ink">
          {label}
        </label>
        {description ? (
          <span id={descriptionId} className="text-[13px] leading-snug text-ink-muted">
            {description}
          </span>
        ) : null}
      </div>
    </div>
  );
}
