import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-smooth',
  {
    variants: {
      variant: {
        default: 'bg-[#F3F3F3] text-[#111111] dark:bg-[#292929] dark:text-[#F7F7F7]',
        emerald: 'bg-[#111111] text-white dark:bg-white dark:text-[#111111]',
        neutral: 'bg-[#F3F3F3] text-[#666666] dark:bg-[#222222] dark:text-[#999999]',
        warning: 'border border-[#E5E5E5] bg-[#F3F3F3] text-[#111111] dark:border-[#2E2E2E] dark:bg-[#292929] dark:text-white',
        danger: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
        info: 'bg-[#F3F3F3] text-[#111111] dark:bg-[#292929] dark:text-[#F7F7F7]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
