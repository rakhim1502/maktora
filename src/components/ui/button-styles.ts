import { cn } from '@/lib/utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'neutral';
/**
 * E2 sizes: `sm` 44px (site nav), `md` 48px (desktop/app default),
 * `lg` 52px (recipient screens and marketing hero CTAs).
 */
export type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'relative inline-flex items-center justify-center rounded-xs font-sans font-medium no-underline select-none ' +
  'transition-[background-color,color,border-color,transform] duration-200 ease-paper ' +
  'active:translate-y-px disabled:active:translate-y-0 aria-busy:active:translate-y-0 ' +
  'cursor-pointer disabled:cursor-not-allowed aria-busy:cursor-progress';

// Loading keeps the variant's colours (E2); only `disabled` greys a button out.
const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-burgundy text-ivory hover:bg-burgundy-hover hover:text-ivory active:bg-burgundy-hover ' +
    'disabled:bg-ink/12 disabled:text-ink/45',
  secondary:
    'border border-burgundy bg-transparent text-burgundy hover:bg-burgundy/7 hover:text-burgundy active:bg-burgundy/12 ' +
    'disabled:border-ink/20 disabled:bg-transparent disabled:text-ink/40',
  danger:
    'bg-error text-ivory hover:bg-error-hover hover:text-ivory active:bg-error-hover focus-visible:outline-error ' +
    'disabled:bg-ink/12 disabled:text-ink/45',
  neutral:
    'border border-ink/35 bg-transparent text-ink hover:border-ink/60 hover:bg-ink/4 hover:text-ink ' +
    'disabled:border-ink/15 disabled:text-ink/40',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-[22px] text-[14px] tracking-button',
  md: 'min-h-12 px-[22px] text-[14px]',
  lg: 'min-h-[52px] px-[30px] text-[15px] tracking-button',
};

export function buttonClasses({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
} = {}): string {
  return cn(base, variants[variant], sizes[size], fullWidth && 'w-full', className);
}
