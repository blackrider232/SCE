import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from './utils';

const badgeVariants = cva('inline-flex max-w-full items-center gap-1 break-words rounded-badge border px-1.5 py-px text-left text-xs font-medium leading-4.5 [&_svg]:shrink-0', {
  variants: {
    variant: {
      default: 'border-line bg-surface-3 text-ink-2',
      tone: 'border-(--tone-bd) bg-(--tone-bg) text-(--tone-fg)',
    },
  },
  defaultVariants: { variant: 'default' },
});

export function Badge({ className, variant, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}
