'use client';

import Link from 'next/link';
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import type { IconName } from '@/components/ui/kit.types';
import { matchesQuery } from '@/core/text';
import { appHomeHref, type ResolvedApp } from './apps';
import { resolveHref } from './nav-model';
import { useDisclosure } from './use-disclosure';

interface Hit { id: string; label: string; hint: string; href: string; icon: IconName }

/** Every app and function the actor can open, as search hits. */
export function findTargets(apps: ReadonlyArray<ResolvedApp>, eventId: string | null): Hit[] {
  return apps.flatMap((a) => [
    { id: `app:${a.app.id}`, label: a.app.name, hint: 'Ứng dụng', href: appHomeHref(a), icon: a.app.icon },
    ...[...a.items, ...a.eventItems].map((n) => ({ id: n.id, label: n.label, hint: a.app.name, href: resolveHref(n.href, n.id, eventId), icon: n.icon })),
  ]);
}

/**
 * Search box for functions: type part of a name ("khach", "check-in") and pick a hit; Enter opens the first.
 * `variant="hero"` is the large box on the home screen, the default is the pill in the top bar.
 */
export function QuickFind({ apps, eventId, pathname, variant = 'bar' }: { apps: ReadonlyArray<ResolvedApp>; eventId: string | null; pathname: string; variant?: 'bar' | 'hero' }) {
  const { open, setOpen, root } = useDisclosure(pathname);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const links = useRef<Array<HTMLAnchorElement | null>>([]);
  const targets = useMemo(() => findTargets(apps, eventId), [apps, eventId]);
  const hits = q.trim() ? targets.filter((t) => matchesQuery(q, t.label, t.hint)).slice(0, 8) : targets.slice(0, 8);
  const shown = open && hits.length > 0;

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, hits.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && hits[active]) { e.preventDefault(); links.current[active]?.click(); }
  };

  const hero = variant === 'hero';
  return (
    <div ref={root} className={cn('relative', hero ? 'w-full' : 'w-64 xl:w-72')}>
      <Icon name="search" size={hero ? 20 : 16} className={cn('pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink-muted', hero ? 'left-5' : 'left-3')} />
      <input
        type="search"
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown ? `${listId}-${active}` : undefined}
        aria-label="Tìm chức năng"
        placeholder={hero ? 'Tìm nhanh chức năng: khách mời, check-in, báo cáo…' : 'Tìm chức năng…'}
        value={q}
        onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
        autoComplete="off"
        className={cn(
          'w-full text-ink placeholder:text-ink-muted focus-visible:outline-offset-0',
          hero
            ? 'h-14 rounded-full border border-transparent bg-surface pl-13 pr-5 text-base shadow-tile'
            : 'h-9 rounded-control border border-transparent bg-surface-3 pl-9 pr-4 text-sm hover:border-line focus-visible:bg-surface',
        )}
      />
      {shown && (
        <ul id={listId} role="listbox" aria-label="Kết quả tìm chức năng" className="absolute inset-x-0 top-full z-50 mt-2 max-h-96 animate-pop-in overflow-auto rounded-popover border border-line bg-surface p-1.5 text-left shadow-pop">
          {hits.map((h, i) => (
            <li key={h.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link
                ref={(el) => { links.current[i] = el; }}
                href={h.href}
                tabIndex={-1}
                onClick={() => { setOpen(false); setQ(''); }}
                onMouseEnter={() => setActive(i)}
                className={cn('flex min-h-touch items-center gap-3 rounded-control px-2.5 py-1.5', i === active && 'bg-surface-3')}
              >
                <Icon name={h.icon} size={16} className="shrink-0 text-link" />
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{h.label}</span>
                <span className="shrink-0 text-xs text-ink-muted">{h.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
