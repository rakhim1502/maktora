import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export interface CheckboxProps extends Omit<ComponentProps<'input'>, 'type' | 'id'> {
  id?: string;
  label: ReactNode;
  description?: ReactNode;
}

/** Native checkbox dressed per E2: 18px, burgundy fill, ivory tick, 2px corners. */
export function Checkbox({ id: idProp, label, description, className, ...props }: CheckboxProps) {
  const autoId = useId();
  const id = idProp ?? `checkbox-${autoId}`;
  return (
    <div className={cn('flex items-start gap-3', className)}>
      <span className="relative mt-[3px] flex size-[18px] shrink-0">
        <input
          id={id}
          type="checkbox"
          className={cn(
            'peer size-[18px] cursor-pointer appearance-none rounded-xs border-[1.5px] border-ink-muted bg-paper',
            'checked:border-burgundy checked:bg-burgundy',
            'disabled:cursor-not-allowed disabled:opacity-50',
          )}
          aria-describedby={description ? `${id}-description` : undefined}
          {...props}
        />
        <svg
          aria-hidden
          viewBox="0 0 14 14"
          className="pointer-events-none absolute inset-[3px] hidden size-3 peer-checked:block"
        >
          <path d="M2 7.5 L5.5 11 L12 3.5" fill="none" stroke="#F5F0E7" strokeWidth="2" />
        </svg>
      </span>
      <span className="flex flex-col gap-0.5">
        <label htmlFor={id} className="cursor-pointer text-[14px] leading-snug text-ink">
          {label}
        </label>
        {description ? (
          <span id={`${id}-description`} className="text-[13px] leading-snug text-ink-muted">
            {description}
          </span>
        ) : null}
      </span>
    </div>
  );
}
