'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';
import { Button } from './button';

export interface ConfirmDialogProps {
  open: boolean;
  /** Called on cancel, Esc, or after confirm resolves. */
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  eyebrow: ReactNode;
  title: ReactNode;
  /** Say what will be lost. */
  body: ReactNode;
  cancelLabel: ReactNode;
  confirmLabel: ReactNode;
  confirmLoadingLabel?: ReactNode;
  loading?: boolean;
  tone?: 'danger' | 'primary';
}

/**
 * Confirmation dialog (E2 "Tasdiqlash oynasi"):
 * says what it is, explains what will be lost, the safe choice comes first,
 * focus starts on the safe choice, and Esc closes.
 *
 * Built on the native <dialog> element: it renders in the top layer, traps
 * focus, makes the page inert and restores focus on close, with no extra JS.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  eyebrow,
  title,
  body,
  cancelLabel,
  confirmLabel,
  confirmLoadingLabel,
  loading = false,
  tone = 'danger',
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      onCancel={(event) => {
        // Esc: close through React state so `open` stays the source of truth.
        event.preventDefault();
        if (!loading) onClose();
      }}
      className={cn(
        'm-auto w-[min(440px,calc(100vw-40px))] border border-ink/16 bg-ivory grain p-6 text-ink shadow-dialog',
        'backdrop:bg-ink/40',
      )}
    >
      <div className="flex flex-col gap-3">
        <span className={cn('eyebrow', tone === 'danger' && 'text-error')}>{eyebrow}</span>
        <h2 id={`${id}-title`} className="m-0 font-serif text-[26px] leading-[1.1] font-normal">
          {title}
        </h2>
        <p id={`${id}-body`} className="m-0 text-[13px] leading-[1.55] text-ink-soft">
          {body}
        </p>
        <div className="mt-1 flex flex-wrap justify-end gap-2">
          <Button ref={cancelRef} variant="neutral" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            loading={loading}
            loadingLabel={confirmLoadingLabel}
            onClick={() => void onConfirm()}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
