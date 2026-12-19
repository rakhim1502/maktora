import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * Field states (E2): default · hover · focus · filled · error · success · disabled.
 * Labels are always visible, help sits below, errors explain what to fix.
 *
 * Inputs are 16px on phones (prevents iOS zoom-on-focus) and 15px from the
 * tablet breakpoint up, as drawn.
 */
export const controlClasses =
  'w-full rounded-xs border bg-paper px-3.5 text-ink font-sans text-[16px] tablet:text-[15px] ' +
  'border-ink/35 placeholder:text-ink/55 hover:border-ink/60 ' +
  'transition-[border-color,box-shadow] duration-150 ease-paper ' +
  'focus:border-burgundy focus:shadow-[0_0_0_3px_rgb(100_43_59/0.15)] focus-visible:outline-none ' +
  'aria-invalid:border-error aria-invalid:hover:border-error ' +
  'data-[state=success]:border-success ' +
  'disabled:cursor-not-allowed disabled:border-ink/15 disabled:bg-ink/4 disabled:text-ink/40';

interface FieldShellProps {
  id: string;
  label: ReactNode;
  help?: ReactNode;
  error?: ReactNode;
  success?: ReactNode;
  optionalLabel?: ReactNode;
  className?: string;
  children: ReactNode;
  helpId: string;
  messageId: string;
}

function FieldShell({
  id,
  label,
  help,
  error,
  success,
  optionalLabel,
  className,
  children,
  helpId,
  messageId,
}: FieldShellProps) {
  const message = error ?? success;
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-ink">
        {label}
        {optionalLabel ? (
          <span className="font-normal text-ink-muted"> · {optionalLabel}</span>
        ) : null}
      </label>
      {children}
      {message ? (
        <p
          id={messageId}
          className={cn(
            'm-0 min-h-4 text-[12px] leading-snug',
            error ? 'text-error' : 'text-success',
          )}
          // Errors are announced immediately; success politely.
          role={error ? 'alert' : 'status'}
        >
          {message}
        </p>
      ) : null}
      {help ? (
        <p id={helpId} className="m-0 min-h-4 text-[12px] leading-snug text-ink-muted">
          {help}
        </p>
      ) : null}
    </div>
  );
}

function describedBy(...ids: Array<string | false | undefined>): string | undefined {
  const value = ids.filter(Boolean).join(' ');
  return value.length > 0 ? value : undefined;
}

export interface TextFieldProps extends Omit<ComponentProps<'input'>, 'id'> {
  id?: string;
  label: ReactNode;
  help?: ReactNode;
  /** Error message. Sets aria-invalid. */
  error?: ReactNode;
  /** Confirmation such as "Saqlandi". */
  success?: ReactNode;
  /** Shown after the label, e.g. "ixtiyoriy". */
  optionalLabel?: ReactNode;
  containerClassName?: string;
}

export function TextField({
  id: idProp,
  label,
  help,
  error,
  success,
  optionalLabel,
  className,
  containerClassName,
  ...props
}: TextFieldProps) {
  const autoId = useId();
  const id = idProp ?? `field-${autoId}`;
  const helpId = `${id}-help`;
  const messageId = `${id}-message`;
  return (
    <FieldShell
      id={id}
      label={label}
      help={help}
      error={error}
      success={success}
      optionalLabel={optionalLabel}
      className={containerClassName}
      helpId={helpId}
      messageId={messageId}
    >
      <input
        id={id}
        className={cn(controlClasses, 'min-h-12', className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(
          Boolean(error ?? success) && messageId,
          Boolean(help) && helpId,
        )}
        data-state={success && !error ? 'success' : undefined}
        {...props}
      />
    </FieldShell>
  );
}

export interface TextAreaFieldProps extends Omit<ComponentProps<'textarea'>, 'id'> {
  id?: string;
  label: ReactNode;
  help?: ReactNode;
  error?: ReactNode;
  success?: ReactNode;
  optionalLabel?: ReactNode;
  containerClassName?: string;
}

export function TextAreaField({
  id: idProp,
  label,
  help,
  error,
  success,
  optionalLabel,
  className,
  containerClassName,
  rows = 4,
  ...props
}: TextAreaFieldProps) {
  const autoId = useId();
  const id = idProp ?? `field-${autoId}`;
  const helpId = `${id}-help`;
  const messageId = `${id}-message`;
  return (
    <FieldShell
      id={id}
      label={label}
      help={help}
      error={error}
      success={success}
      optionalLabel={optionalLabel}
      className={containerClassName}
      helpId={helpId}
      messageId={messageId}
    >
      <textarea
        id={id}
        rows={rows}
        className={cn(controlClasses, 'resize-y py-3 leading-relaxed', className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(
          Boolean(error ?? success) && messageId,
          Boolean(help) && helpId,
        )}
        data-state={success && !error ? 'success' : undefined}
        {...props}
      />
    </FieldShell>
  );
}
