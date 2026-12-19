import type { ComponentProps } from 'react';
import { Link } from '@/i18n/navigation';
import { buttonClasses, type ButtonSize, type ButtonVariant } from './button-styles';

type LinkProps = ComponentProps<typeof Link>;

export interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

/** A link styled as a button (navigation, not an action). Locale-aware. */
export function ButtonLink({
  variant = 'primary',
  size = 'md',
  fullWidth,
  className,
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link className={buttonClasses({ variant, size, fullWidth, className })} {...props}>
      {children}
    </Link>
  );
}
