import type { ReactNode } from 'react';
import { controlClass } from './control-class';
import { cn } from './shadcn/utils';
import { Icon } from './icons';

/** A native select without the platform arrow; SelectFrame draws one chevron in the token colour instead. Kit-internal. */
export const selectClass = cn(controlClass, 'appearance-none pr-10');

export function SelectFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative">
      {children}
      <Icon name="chevron-down" size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
    </div>
  );
}
