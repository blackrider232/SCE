import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/icons';

/**
 * The record card of every /events/[eventId]/* page, under the page header: event name and meta on the left,
 * the features' eventActions on the right, and the active entry's sub-tabs along its bottom edge. Switching to
 * another event is the sidebar's "Chuyển sự kiện" (EventPicker), not part of the card.
 */
export function EventHeader({
  title, meta, actions, tabs,
}: {
  title: string;
  /** Date, venue, department as short text lines. */
  meta?: ReadonlyArray<string>;
  actions?: ReadonlyArray<ReactNode>;
  /** The sub-tab bar (EventSubTabs). */
  tabs?: ReactNode;
}) {
  return (
    <section aria-label="Thông tin sự kiện" className="rounded-card border border-line bg-surface px-4 shadow-card sm:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
        <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
          <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-control bg-selected text-link">
            <Icon name="calendar-check" size={20} />
          </span>
          <div className="min-w-0">
          <h2 className="text-md font-semibold text-ink">{title}</h2>
          {meta && meta.length > 0 && (
            <ul className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-ink-muted">
              {meta.map((m) => <li key={m}>{m}</li>)}
            </ul>
          )}
          </div>
        </div>
        {actions && actions.length > 0 && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {tabs && <div className="pb-4">{tabs}</div>}
    </section>
  );
}
