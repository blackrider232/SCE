import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from './utils';

// shadcn/ui Alert. The kit passes data-tone, so one look serves info, success, warning and danger.
const alertVariants = cva('relative flex w-full flex-wrap items-start gap-2.5 rounded-popover border px-3.5 py-3 text-sm sm:flex-nowrap', {
  variants: {
    variant: {
      default: 'border-line bg-surface text-ink',
      tone: 'border-(--tone-bd) bg-(--tone-bg) text-(--tone-fg)',
    },
  },
  defaultVariants: { variant: 'default' },
});

export function Alert({ className, variant, ...props }: ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}
export function AlertTitle({ className, ...props }: ComponentProps<'p'>) {
  return <p data-slot="alert-title" className={cn('font-semibold', className)} {...props} />;
}
export function AlertDescription({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="alert-description" className={cn('leading-relaxed', className)} {...props} />;
}
