import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ButtonHTMLAttributes, Ref } from 'react';
import { cn } from '../lib/cn.js';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 font-medium tracking-tight ' +
    'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ' +
    'focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-ink text-ink-foreground hover:bg-accent hover:text-accent-foreground',
        secondary: 'bg-field text-foreground shadow-well hover:bg-border',
        ghost: 'text-foreground-muted hover:bg-surface-muted hover:text-foreground',
        danger: 'bg-danger text-accent-foreground hover:opacity-90',
        tool: 'text-foreground-muted hover:bg-surface-muted hover:text-foreground',
      },
      size: {
        sm: 'h-8 rounded-full px-3.5 text-sm',
        md: 'h-11 rounded-full px-5 text-body',
        icon: 'size-10 rounded-tool',
        'icon-sm': 'size-7 rounded-item',
      },
      selected: { true: '', false: '' },
    },
    compoundVariants: [{ variant: 'tool', selected: true, class: 'bg-accent/15 text-accent' }],
    defaultVariants: { variant: 'secondary', size: 'md', selected: false },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    ref?: Ref<HTMLButtonElement>;
  };

export const Button = ({
  className,
  variant,
  size,
  selected,
  asChild = false,
  ...props
}: ButtonProps) => {
  const Component = asChild ? Slot : 'button';
  return (
    <Component className={cn(buttonVariants({ variant, size, selected }), className)} {...props} />
  );
};
