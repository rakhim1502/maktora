'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export interface OptionRowItem<V extends string> {
  value: V;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}

export interface OptionRowsProps<V extends string> {
  name: string;
  legend: ReactNode;
  /** Visually hide the legend when a heading already names the group. */
  hideLegend?: boolean;
  options: ReadonlyArray<OptionRowItem<V>>;
  /** Controlled selection; `null` for "nothing chosen yet" (still controlled). */
  value?: V | null;
  defaultValue?: V;
  onValueChange?: (value: V) => void;
  className?: string;
}

/**
 * "Variant qatorlari" (E2): a radio group drawn as rows with Cormorant labels.
 * Selected row: paper background with a 1px burgundy ring and a filled dot.
 * Native radios underneath give arrow-key navigation for free.
 */
export function OptionRows<V extends string>({
  name,
  legend,
  hideLegend = false,
  options,
  value,
  defaultValue,
  onValueChange,
  className,
}: OptionRowsProps<V>) {
  return (
    <fieldset className={cn('m-0 flex min-w-0 flex-col border-0 p-0', className)}>
      <legend className={cn('mb-2.5 eyebrow', hideLegend && 'sr-only')}>{legend}</legend>
      {options.map((option) => {
        const controlled = value !== undefined;
        return (
          <label
            key={option.value}
            className={cn(
              'group flex min-h-16 cursor-pointer items-center gap-3.5 border-b border-ink/14 px-3.5 py-2',
              'transition-[background-color,box-shadow] duration-150 ease-paper hover:bg-paper/70',
              'has-checked:border-transparent has-checked:bg-paper has-checked:shadow-[inset_0_0_0_1px_var(--color-burgundy)]',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-burgundy',
              'has-disabled:cursor-not-allowed has-disabled:opacity-50',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              disabled={option.disabled}
              {...(controlled
                ? { checked: value === option.value }
                : { defaultChecked: defaultValue === option.value })}
              onChange={() => onValueChange?.(option.value)}
              className={cn(
                'size-4 shrink-0 cursor-pointer appearance-none rounded-full border-[1.5px] border-ink-muted',
                'checked:border-[5px] checked:border-burgundy focus-visible:outline-none',
              )}
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-serif text-[24px] leading-tight">{option.label}</span>
              {option.hint ? (
                <span className="text-[13px] leading-snug text-ink-muted">{option.hint}</span>
              ) : null}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
