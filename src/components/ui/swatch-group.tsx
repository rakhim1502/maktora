'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export interface SwatchOption<V extends string> {
  value: V;
  /** Accessible colour name, e.g. "To‘q bordo". */
  label: string;
  color: string;
}

export interface SwatchGroupProps<V extends string> {
  name: string;
  legend: ReactNode;
  hideLegend?: boolean;
  options: ReadonlyArray<SwatchOption<V>>;
  value?: V;
  defaultValue?: V;
  onValueChange?: (value: V) => void;
  className?: string;
}

/**
 * Colour swatches (E2 "Rang namunalari"): 44px targets with a 30px colour dot.
 * The selected swatch gets a 1px INK ring, so selection never depends on
 * colour alone. Each swatch has a spoken colour name.
 */
export function SwatchGroup<V extends string>({
  name,
  legend,
  hideLegend = false,
  options,
  value,
  defaultValue,
  onValueChange,
  className,
}: SwatchGroupProps<V>) {
  return (
    <fieldset className={cn('m-0 min-w-0 border-0 p-0', className)}>
      <legend className={cn('mb-2.5 eyebrow', hideLegend && 'sr-only')}>{legend}</legend>
      <div className="flex flex-wrap gap-2.5">
        {options.map((option) => (
          <label
            key={option.value}
            title={option.label}
            className={cn(
              'flex size-11 cursor-pointer items-center justify-center rounded-full border border-transparent',
              'transition-[border-color] duration-150 ease-paper hover:border-ink/40',
              'has-checked:border-ink',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-burgundy',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              aria-label={option.label}
              className="sr-only"
              {...(value !== undefined
                ? { checked: value === option.value }
                : { defaultChecked: defaultValue === option.value })}
              onChange={() => onValueChange?.(option.value)}
            />
            <span
              aria-hidden
              className="size-[30px] rounded-full shadow-[inset_0_0_0_1px_rgb(41_37_34/0.12)]"
              style={{ backgroundColor: option.color }}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
