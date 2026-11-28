import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from './utils';

// shadcn/ui Card, ChatGPT look: white (dark grey) surface, hairline border, 16 px corners, almost no shadow.
export function Card({ className, asChild = false, ...props }: ComponentProps<'div'> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'div';
  return <Comp data-slot="card" className={cn('flex flex-col rounded-card border border-line bg-surface text-ink shadow-card', className)} {...props} />;
}
export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-header" className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-5 pt-4', className)} {...props} />;
}
export function CardTitle({ className, ...props }: ComponentProps<'h2'>) {
  return <h2 data-slot="card-title" className={cn('text-md font-semibold text-ink', className)} {...props} />;
}
export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p data-slot="card-description" className={cn('text-xs text-ink-muted', className)} {...props} />;
}
export function CardAction({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-action" className={cn('flex flex-wrap items-center gap-2', className)} {...props} />;
}
export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-content" className={cn('p-5', className)} {...props} />;
}
export function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-footer" className={cn('flex items-center border-t border-line px-5 py-3', className)} {...props} />;
}
