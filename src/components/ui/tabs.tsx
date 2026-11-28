'use client';

import Link from 'next/link';
import { useRef, type KeyboardEvent } from 'react';
import type { LinkTabsProps, TabItem, TabsProps } from './kit.types';
import { cn } from './cn';
import { Icon } from './icons';

type Variant = 'pill' | 'underline' | 'segmented';

const LIST: Record<Variant, string> = {
  pill: 'flex gap-1 overflow-x-auto overflow-y-hidden pb-1',
  underline: 'flex gap-4 overflow-x-auto overflow-y-hidden border-b border-line',
  segmented: 'inline-flex max-w-full gap-0.5 overflow-x-auto overflow-y-hidden rounded-control bg-line p-1',
};

function itemClass(variant: Variant, active: boolean): string {
  const base = 'inline-flex min-h-touch shrink-0 items-center gap-1.5 whitespace-nowrap text-sm transition-colors focus-visible:-outline-offset-2';
  if (variant === 'pill') {
    return cn(base, 'rounded-control px-3.5', active ? 'bg-selected font-semibold text-link' : 'font-medium text-ink-2 hover:bg-surface-3 hover:text-ink');
  }
  if (variant === 'underline') {
    return cn(base, '-mb-px border-b-2 px-0.5', active ? 'border-link font-semibold text-ink' : 'border-transparent font-medium text-ink-muted hover:border-line-strong hover:text-ink');
  }
  return cn(base, 'rounded-control-inner px-3.5', active ? 'bg-surface font-semibold text-ink shadow-card ring-1 ring-line-strong' : 'font-medium text-ink-2 hover:text-ink');
}

/** The count chip contrasts with what sits behind it: the selected pill, the grey segmented track, or the page. */
function countClass(variant: Variant, active: boolean): string {
  if (variant === 'pill' && active) return 'bg-surface text-link';
  if (variant === 'segmented' && !active) return 'bg-surface text-ink-2';
  return 'bg-surface-3 text-ink-2';
}

function TabContent({ item, variant, active }: { item: TabItem; variant: Variant; active: boolean }) {
  return (
    <>
      {item.icon && <Icon name={item.icon} size={16} />}
      <span>{item.label}</span>
      {item.count !== undefined && (
        <span
          className={cn(
            // relative: the sr-only text is absolute, and without a positioned parent inside the scroller it escapes the clip and widens the page.
            'relative rounded-full px-1.5 text-2xs font-semibold tabular-nums',
            countClass(variant, active),
          )}
        >
          <span aria-hidden="true">{item.count}</span>
          <span className="sr-only">, {item.count} mục</span>
        </span>
      )}
    </>
  );
}

/** Each tab is a link, so the state survives a reload and can be shared. */
export function LinkTabs({ items, activeId, variant = 'pill', label = 'Phân mục' }: LinkTabsProps) {
  return (
    <nav aria-label={label}>
      <ul className={LIST[variant]}>
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <li key={item.id} className="shrink-0">
              <Link href={item.href} aria-current={active ? 'page' : undefined} className={itemClass(variant, active)}>
                <TabContent item={item} variant={variant} active={active} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Client-state tabs: roving tabindex, arrow keys, Home and End. */
export function Tabs({ items, value, onChange, variant = 'pill' }: TabsProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const move = (from: number, key: string) => {
    const last = items.length - 1;
    const to = key === 'ArrowRight' ? (from === last ? 0 : from + 1) : key === 'ArrowLeft' ? (from === 0 ? last : from - 1) : key === 'Home' ? 0 : last;
    const target = items[to];
    if (!target) return;
    onChange(target.id);
    refs.current[to]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      move(index, e.key);
    }
  };

  return (
    <div role="tablist" aria-orientation="horizontal" className={LIST[variant]}>
      {items.map((item, i) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={itemClass(variant, active)}
          >
            <TabContent item={item} variant={variant} active={active} />
          </button>
        );
      })}
    </div>
  );
}
