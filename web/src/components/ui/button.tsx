import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { clsx } from 'clsx';

export type ButtonProps = React.ComponentProps<'button'> & {
  asChild?: boolean;
  variant?: 'default' | 'outline' | 'ghost' | 'destructive' | 'outline-danger' | 'link';
  size?: 'default' | 'compact' | 'touch' | 'icon';
  loading?: boolean;
};

export function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  loading = false,
  style,
  children,
  disabled,
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot : 'button';
  return (
    <Component
      className={clsx(
        'ui-button',
        variant === 'default' && 'ui-button-primary',
        variant === 'outline' && 'ui-button-outline',
        variant === 'ghost' && 'ui-button-ghost',
        variant === 'destructive' && 'ui-button-danger',
        variant === 'outline-danger' && 'ui-button-outline outline-danger',
        variant === 'link' && 'ui-button-link',
        `ui-button-${size}`,
        className
      )}
      style={style}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {children}
    </Component>
  );
}
