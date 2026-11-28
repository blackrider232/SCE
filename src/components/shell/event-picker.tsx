'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Dialog } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { Icon } from '@/components/ui/icons';
import { todayVN } from '@/core/dates';
import { usePref } from '@/core/prefs';
import { useEventPicker } from './app-shell';
import { finderView, MAX_MATCHES, parseIds, pushRecent, togglePinned, type FinderEvent } from './event-finder';
import { eventPath, switchEventHref } from './nav-model';

/** The event ids last opened here, newest first, kept on this device. */
function useRecentEvents(): [ReadonlyArray<string>, (id: string) => void] {
  const [raw, setRaw] = usePref<string>('sce_events_recent', '[]');
  const list = useMemo(() => parseIds(raw), [raw]);
  const push = useCallback((id: string) => setRaw(JSON.stringify(pushRecent(parseIds(raw), id))), [raw, setRaw]);
  return [list, push];
}

/** The event ids pinned on this device, newest first. */
function usePinnedEvents(): [ReadonlyArray<string>, (id: string) => void] {
  const [raw, setRaw] = usePref<string>('sce_events_pinned', '[]');
  const list = useMemo(() => parseIds(raw), [raw]);
  const toggle = useCallback((id: string) => setRaw(JSON.stringify(togglePinned(parseIds(raw), id))), [raw, setRaw]);
  return [list, toggle];
}

/**
 * Search box and sectioned list of events. Type part of a name, place or date ("tokyo", "lotte", "11/2026") and pick one;
 * Enter opens the highlighted one. With no query it lists the event open now, pinned and recent events, and the next
 * ones, so a long list is never scanned by eye.
 */
export function EventFinder({
  events, currentId = null, hrefFor, onPick, autoFocus = false,
}: {
  events: ReadonlyArray<FinderEvent>;
  currentId?: string | null;
  hrefFor: (eventId: string) => string;
  onPick?: () => void;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [pinned, togglePin] = usePinnedEvents();
  const [recent] = useRecentEvents();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const today = todayVN();
  const view = useMemo(() => finderView({ events, query: q, currentId, pinned, recent, today }), [events, q, currentId, pinned, recent, today]);
  const flat = view.sections.flatMap((s) => s.events);
  // An event is listed once (the sections do not repeat), so its place in the flat list is its keyboard index.
  const indexOf = new Map(flat.map((e, i) => [e.id, i]));

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  const open = (id: string) => {
    onPick?.();
    router.push(hrefFor(id));
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, flat.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && flat[active]) { e.preventDefault(); open(flat[active].id); }
  };

  return (
    <div>
      <div className="relative">
        <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={flat.length > 0 ? `${listId}-${active}` : undefined}
          aria-label="Tìm sự kiện"
          placeholder="Tìm theo tên, địa điểm, phòng chủ trì…"
          value={q}
          onChange={(e) => { setQ(e.target.value); setActive(0); }}
          onKeyDown={onKey}
          autoComplete="off"
          className="h-10 w-full rounded-control border border-control-border bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus-visible:outline-offset-0"
        />
      </div>

      <ul id={listId} role="listbox" aria-label="Sự kiện" className="mt-2 max-h-[min(24rem,60dvh)] overflow-y-auto">
        {view.sections.map((section) => (
          <li key={section.id} role="presentation">
            <p className="px-2.5 pb-1 pt-2 text-xs font-medium text-ink-muted">{section.title}</p>
            <ul role="presentation" className="space-y-px">
              {section.events.map((ev) => {
                const i = indexOf.get(ev.id) ?? 0;
                const isPinned = pinned.includes(ev.id);
                return (
                  <li key={ev.id} role="presentation" className="flex items-center gap-1">
                    <Link
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={i === active}
                      href={hrefFor(ev.id)}
                      tabIndex={-1}
                      onClick={onPick}
                      onMouseEnter={() => setActive(i)}
                      className={cn('flex min-h-touch min-w-0 flex-1 flex-col justify-center rounded-control px-2.5 py-1.5', i === active && 'bg-surface-3')}
                    >
                      <span className="truncate text-sm font-medium text-ink">{ev.name}</span>
                      <span className="truncate text-xs text-ink-muted">
                        {ev.dateLabel}{ev.department ? ` · ${ev.department}` : ''}{ev.id === currentId ? ' · đang xem' : ''}
                      </span>
                    </Link>
                    <button
                      type="button"
                      aria-pressed={isPinned}
                      aria-label={isPinned ? `Bỏ ghim "${ev.name}"` : `Ghim "${ev.name}"`}
                      title={isPinned ? 'Bỏ ghim' : 'Ghim sự kiện'}
                      onClick={() => togglePin(ev.id)}
                      className="inline-flex size-touch shrink-0 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink aria-pressed:text-warning-ink"
                    >
                      <Icon name="star" size={16} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>

      {events.length === 0 && <p className="px-2.5 py-3 text-sm text-ink-muted">Chưa có sự kiện nào.</p>}
      {events.length > 0 && flat.length === 0 && <p className="px-2.5 py-3 text-sm text-ink-muted">Không có sự kiện nào khớp “{q.trim()}”.</p>}
      {q.trim() && view.total > view.shown && (
        <p className="px-2.5 pt-2 text-xs text-ink-muted">Hiển thị {MAX_MATCHES} trên {view.total} kết quả. Gõ thêm để thu hẹp.</p>
      )}
    </div>
  );
}

/** The picker as a page body: choosing an event opens `segment` (an area such as 'guests') in it. */
export function EventFinderForSegment({ events, segment }: { events: ReadonlyArray<FinderEvent>; segment: string }) {
  return <EventFinder events={events} hrefFor={(id) => eventPath(id, segment)} autoFocus />;
}

/**
 * "Chuyển sự kiện": the picker in a dialog, opened from the event sidebar or Ctrl K (Cmd K) anywhere in an event. It keeps
 * the area open now (Khách mời stays Khách mời), and records this event as recently opened.
 */
export function EventPicker({ events, currentId }: { events: ReadonlyArray<FinderEvent>; currentId: string }) {
  const { open, setOpen } = useEventPicker();
  const pathname = usePathname();
  const [recent, pushVisit] = useRecentEvents();

  // Record the visit once per event, not on every change to the stored list.
  const recorded = useRef<string | null>(null);
  useEffect(() => {
    if (recorded.current === currentId) return;
    recorded.current = currentId;
    if (recent[0] !== currentId) pushVisit(currentId);
  }, [currentId, recent, pushVisit]);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  return (
    <Dialog open={open} onClose={() => setOpen(false)} title="Chuyển sự kiện" subtitle="Giữ nguyên mục đang xem" icon="arrow-left-right" size="md">
      <EventFinder events={events} currentId={currentId} hrefFor={(id) => switchEventHref(pathname, id)} onPick={() => setOpen(false)} autoFocus />
    </Dialog>
  );
}
