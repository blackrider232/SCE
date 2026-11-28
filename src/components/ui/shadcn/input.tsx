import type { ComponentProps } from 'react';
import { cn } from './utils';

/**
 * shadcn/ui Input in OpenAI Apps SDK UI geometry: 8 px corners, quiet border, a soft focus ring. The kit's single-line
 * controls (text, number, money, date, time, select, combobox, filter search) and the textarea share the class.
 */
export const inputClass =
  'flex min-h-touch w-full min-w-0 rounded-control border border-control-border bg-surface px-4 text-sm text-ink shadow-xs outline-none transition-[color,border-color,box-shadow] placeholder:text-ink-muted hover:border-ink-muted focus-visible:border-focus focus-visible:outline-none! focus-visible:ring-4 focus-visible:ring-focus/25 aria-invalid:border-danger-ink aria-invalid:ring-danger-ink/15 disabled:cursor-not-allowed disabled:border-line-strong disabled:bg-surface-3 disabled:text-ink-muted';

export function Input({ className, type, ...props }: ComponentProps<'input'>) {
  return <input type={type} data-slot="input" className={cn(inputClass, className)} {...props} />;
}
