import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from './utils';

// shadcn/ui Button in SCE colours and OpenAI Apps SDK UI geometry: 8 px corners (12 px on the large size), solid SCE cobalt primary, quiet outline and ghost.
export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap text-sm font-medium transition-[color,background-color,border-color,box-shadow] disabled:cursor-not-allowed aria-busy:cursor-progress [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-hover disabled:bg-surface-3 disabled:text-control-border',
        destructive: 'bg-danger text-on-solid hover:bg-danger-hover active:bg-danger-hover disabled:bg-surface-3 disabled:text-control-border',
        outline: 'border border-control-border bg-surface text-ink hover:bg-surface-3 active:bg-surface-3 aria-pressed:border-link aria-pressed:bg-selected aria-pressed:text-link disabled:opacity-50',
        ghost: 'text-ink-2 hover:bg-surface-3 hover:text-ink active:bg-surface-3 aria-pressed:bg-selected aria-pressed:text-link disabled:opacity-50',
        link: 'h-auto min-h-0 px-0 text-link underline-offset-4 hover:underline disabled:opacity-50',
      },
      size: {
        default: 'min-h-touch rounded-control px-4',
        lg: 'h-13 gap-2 rounded-control-lg px-6 text-base font-medium',
        icon: 'size-touch rounded-control',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export type ButtonVariantProps = VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, asChild = false, ...props }: ComponentProps<'button'> & ButtonVariantProps & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button';
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
