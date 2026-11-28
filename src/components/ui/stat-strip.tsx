'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { StatItem, StatStripProps } from './kit.types';
import { cn } from './cn';
import { Icon } from './icons';
import { ProgressBar } from './progress-bar';

const COLS: Record<number, string> = {
  1: 'sm:grid-cols-1',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
  5: 'sm:grid-cols-3 lg:grid-cols-5',
  6: 'sm:grid-cols-3 lg:grid-cols-6',
};

function Cell({ item }: { item: StatItem }) {
  const interactive = Boolean(item.onClick || item.href);
  const body: ReactNode = (
    <>
      <span className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
        {item.tone && <span data-tone={item.tone} aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--tone-solid)" />}
        <span className="min-w-0">{item.label}</span>
        {interactive && <Icon name="chevron-right" size={12} className="ml-auto shrink-0 opacity-60" />}
      </span>
      <span className="mt-1 flex items-baseline gap-1 text-xl font-semibold tracking-tight tabular-nums text-ink">
        {item.value}
        {item.ofTotal !== undefined && <span className="text-sm font-normal text-ink-muted">/ {item.ofTotal}</span>}
      </span>
      {item.caption && <span className="mt-0.5 block text-xs text-ink-muted">{item.caption}</span>}
      {item.progress && (
        <span className="mt-2 block">
          <ProgressBar value={item.progress.value} max={item.progress.max} label={item.label} compact />
        </span>
      )}
    </>
  );
  const cls = cn('flex h-full min-w-0 flex-col px-4 py-3 text-left', interactive && 'transition-colors hover:bg-surface-2 focus-visible:-outline-offset-2');
  if (item.href) return <Link href={item.href} className={cls}>{body}</Link>;
  if (item.onClick) return <button type="button" onClick={item.onClick} className={cn(cls, 'w-full')}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

function CompactPill({ item }: { item: StatItem }) {
  const interactive = Boolean(item.onClick || item.href);
  const body = (
    <>
      {item.tone && <span data-tone={item.tone} aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--tone-solid)" />}
      <span>{item.label}</span>
      <span className="font-semibold tabular-nums text-ink">{item.value}</span>
      {item.ofTotal !== undefined && <span className="tabular-nums text-ink-muted">/ {item.ofTotal}</span>}
      {item.caption && <span className="sr-only"> {item.caption}</span>}
    </>
  );
  const cls = cn(
    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
    item.active ? 'border-primary bg-selected text-link' : 'border-line bg-surface text-ink-2 shadow-card',
    interactive && !item.active && 'hover:bg-surface-2 hover:text-ink',
  );
  if (item.href) return <Link href={item.href} title={item.caption} className={cls}>{body}</Link>;
  if (item.onClick) return <button type="button" onClick={item.onClick} title={item.caption} aria-pressed={item.active || undefined} className={cls}>{body}</button>;
  return <div title={item.caption} className={cls}>{body}</div>;
}

/** Headline figures as one bordered band of cells, or a compact inline pill strip with trailing actions. */
export function StatStrip({ items, label, compact, trailing }: StatStripProps) {
  if (compact) {
    return (
      <section aria-label={label} className="flex flex-wrap items-center gap-2">
        <ul className="flex min-w-0 flex-wrap items-center gap-1.5">
          {items.map((item) => (
            <li key={item.id} className="min-w-0">
              <CompactPill item={item} />
            </li>
          ))}
        </ul>
        {trailing && <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">{trailing}</div>}
      </section>
    );
  }
  return (
    <section aria-label={label} className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
      {/* Cell rules are right and bottom shadows; the band clips the ones on its outer edge, so a short last row stays clean. */}
      <ul className={cn('grid', items.length % 2 === 0 ? 'grid-cols-2' : 'grid-cols-1', COLS[Math.min(items.length, 6)] ?? 'lg:grid-cols-6')}>
        {items.map((item) => (
          <li key={item.id} className="min-w-0 shadow-[1px_0_0_0_var(--line),0_1px_0_0_var(--line)]">
            <Cell item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
