import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-2xl text-sm font-semibold transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111] dark:focus-visible:ring-white focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] cursor-pointer',
  {
    variants: {
      variant: {
        default:
          'bg-[#111111] text-white hover:bg-[#292929] shadow-[0_2px_8px_rgba(17,17,17,0.12)] dark:bg-white dark:text-[#111111] dark:hover:bg-[#E5E5E5]',
        secondary:
          'bg-[#F3F3F3] text-[#111111] hover:bg-[#E5E5E5] dark:bg-[#292929] dark:text-white dark:hover:bg-[#383838]',
        outline:
          'border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[#F3F3F3] dark:hover:bg-[#222222]',
        ghost:
          'text-[var(--foreground)] hover:bg-[#F3F3F3] dark:hover:bg-[#222222]',
        destructive:
          'bg-red-600 text-white hover:bg-red-700 shadow-sm',
        destructiveOutline:
          'border border-[var(--border)] bg-[var(--card)] text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30',
      },
      size: {
        default: 'min-h-[44px] px-5 py-2.5',
        sm: 'min-h-[36px] rounded-xl px-3.5 text-xs',
        lg: 'min-h-[52px] rounded-full px-6 text-base',
        icon: 'h-10 w-10 rounded-full',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
