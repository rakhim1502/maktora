'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/utils/cn';

interface ToastAction {
  label: string;
  onAction: () => void;
}

interface ToastInput {
  message: string;
  action?: ToastAction;
  /** Milliseconds before auto-dismiss. Paused while hovered or focused. */
  duration?: number;
}

interface ToastItem extends Required<Pick<ToastInput, 'message' | 'duration'>> {
  id: number;
  action?: ToastAction;
}

interface ToastContextValue {
  toast: (input: ToastInput) => void;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/** Generous default: E3 asks for no hurrying timers. */
const DEFAULT_DURATION = 8000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(({ message, action, duration = DEFAULT_DURATION }: ToastInput) => {
    const id = nextId.current++;
    // One at a time keeps the screen calm; the newest replaces the previous.
    setItems([{ id, message, action, duration }]);
  }, []);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* The live region is always mounted so announcements are reliable. */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-5"
      >
        {items.map((item) => (
          <ToastView key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastView({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => onDismiss(item.id), item.duration);
    return () => window.clearTimeout(timer);
  }, [paused, item.id, item.duration, onDismiss]);

  return (
    <div
      className={cn(
        'on-dark pointer-events-auto flex items-center gap-3 bg-ink px-[18px] py-3.5 text-[14px] text-ivory shadow-toast',
        'animate-[toast-in_250ms_var(--ease-paper)_both]',
      )}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span>{item.message}</span>
      {item.action ? (
        <button
          type="button"
          className="-my-2 min-h-11 cursor-pointer px-1 font-sans text-[14px] text-gold-soft underline-offset-4 hover:underline"
          onClick={() => {
            item.action?.onAction();
            onDismiss(item.id);
          }}
        >
          {item.action.label}
        </button>
      ) : null}
    </div>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>.');
  return context;
}
