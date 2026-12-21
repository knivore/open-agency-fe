import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex pointer-coarse:min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-(--agency-radius-control) text-sm font-medium ring-offset-background transition-[background-color,border-color,color,box-shadow,transform] duration-(--agency-motion-fast) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0 disabled:pointer-events-none disabled:opacity-50 [&>svg]:m-0 [&>svg]:shrink-0 [&>svg:not([class*=size-]):not([class*=h-])]:size-[18px]',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-(--agency-primary-hover)',
        brand: 'bg-primary text-primary-foreground hover:bg-(--agency-primary-hover)',
        destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
        outline:
          'border border-(--agency-control-border) bg-(--agency-control-bg) text-(--agency-control-text) hover:bg-(--agency-control-bg-hover)',
        secondary: 'bg-(--agency-surface-subtle) text-foreground hover:bg-accent',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 px-3',
        lg: 'h-11 px-6',
        icon: 'size-10 pointer-coarse:min-w-11',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, title, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    const inferredTitle =
      title ??
      (size === 'icon' && typeof props['aria-label'] === 'string'
        ? props['aria-label']
        : undefined);
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        title={inferredTitle}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
