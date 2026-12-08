import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-smooth',
  {
    variants: {
      variant: {
        default: 'bg-[#DCEFE5] text-[#134E3D] dark:bg-[#193229] dark:text-[#BCE3D1]',
        emerald: 'bg-[#134E3D] text-white dark:bg-[#2D8A6B]',
        neutral: 'bg-[var(--muted)] text-[var(--muted-foreground)]',
        warning: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
        danger: 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300',
        info: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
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
