'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export interface SegmentedControlProps<V extends string> {
  name: string;
  legend: ReactNode;
  options: ReadonlyArray<{ value: V; label: ReactNode }>;
  value?: V;
  defaultValue?: V;
  onValueChange?: (value: V) => void;
  className?: string;
  /** The frame is ink by default; A4's preview toolbar uses a 30% ink frame. */
  quietFrame?: boolean;
}

/**
 * Segmented control (E2 "Segmentlar"): 1px ink frame; the selected segment is
 * filled ink with ivory text. Native radios underneath; the legend is
 * visually hidden but names the group for assistive tech.
 */
export function SegmentedControl<V extends string>({
  name,
  legend,
  options,
  value,
  defaultValue,
  onValueChange,
  className,
  quietFrame = false,
}: SegmentedControlProps<V>) {
  return (
    <fieldset className={cn('m-0 min-w-0 border-0 p-0', className)}>
      <legend className="sr-only">{legend}</legend>
      <div
        className={cn('inline-flex rounded-xs border', quietFrame ? 'border-ink/30' : 'border-ink')}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'flex min-h-11 cursor-pointer items-center px-4 text-[13px] text-ink',
              'transition-colors duration-150 ease-paper hover:bg-ink/6',
              'has-checked:bg-ink has-checked:text-ivory',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-burgundy',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              className="sr-only"
              {...(value !== undefined
                ? { checked: value === option.value }
                : { defaultChecked: defaultValue === option.value })}
              onChange={() => onValueChange?.(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
