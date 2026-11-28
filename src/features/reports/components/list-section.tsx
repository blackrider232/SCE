'use client';

// A titled list without a card around the table (ui-rules L4): the DataTable
// already draws its own frame, so the heading, its count and the list's
// actions sit on the page above it.

import { useId, type ReactNode } from 'react';

export function ListSection({ title, count, actions, children }: { title: string; count?: number; actions?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id={id} className="text-md font-semibold text-ink">
          {title}
          {count !== undefined && <span className="ml-1.5 font-normal tabular-nums text-ink-muted">({count})</span>}
        </h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
