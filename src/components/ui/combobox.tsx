'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { ComboboxProps } from './kit.types';
import { matchesQuery } from '@/core/text';
import { cn } from './cn';
import { controlClass } from './control-class';
import { useControl } from './use-control';

const DEBOUNCE_MS = 200;
const GAP = 6;
const MAX_LIST = 288;

/** Under the field at its width; above it when the window has more room there. The height fits the room it gets. */
function place(field: DOMRect): CSSProperties {
  const below = window.innerHeight - field.bottom - GAP - 8;
  const above = field.top - GAP - 8;
  const up = below < 200 && above > below;
  const maxHeight = Math.max(120, Math.min(MAX_LIST, up ? above : below));
  return up
    ? { position: 'fixed', left: field.left, width: field.width, bottom: window.innerHeight - field.top + GAP, maxHeight }
    : { position: 'fixed', left: field.left, width: field.width, top: field.bottom + GAP, maxHeight };
}

type Status = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Server-backed search box following the ARIA 1.2 combobox pattern: ArrowDown/Up move,
 * Enter picks, Esc closes (then clears), Tab leaves. The form value is the picked item key.
 */
export function Combobox<T>({ name, search, itemKey, itemLabel, matchText = itemLabel, inputLabel = itemLabel, emptyMessage = 'Không tìm thấy kết quả.', renderItem, onPick }: ComboboxProps<T>) {
  const { id, form, aria } = useControl(name);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ReadonlyArray<T>>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const field = useRef<HTMLInputElement>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);

  // The list is portalled, so a dialog body or a scrolling table never clips it; it follows the field while open.
  useLayoutEffect(() => {
    if (!open) return;
    const follow = () => field.current && setStyle(place(field.current.getBoundingClientRect()));
    follow();
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [open]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const run = (q: string) => {
    clearTimeout(timer.current);
    const mine = ++seq.current;
    setStatus('loading');
    timer.current = setTimeout(async () => {
      try {
        const found = await search(q);
        if (mine !== seq.current) return;
        const ranked = rank(found, q, matchText);
        setItems(ranked);
        setActive(ranked.length > 0 ? 0 : -1);
        setStatus('ready');
      } catch {
        if (mine !== seq.current) return;
        setItems([]);
        setStatus('error');
      }
    }, DEBOUNCE_MS);
  };

  const pick = (item: T) => {
    seq.current++;
    clearTimeout(timer.current);
    setQuery(inputLabel(item));
    setOpen(false);
    setStatus('idle');
    form?.setValue(name, itemKey(item), { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
    onPick(item);
  };

  /** Focus and click both open the list; the first time (or after a failure) it fetches for what is typed, so an empty box offers the default results. */
  const openList = () => {
    setOpen(true);
    if (status === 'idle' || status === 'error') run(query);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        if (status === 'idle' || status === 'error') run(query);
        return;
      }
      if (items.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a + step + items.length) % items.length);
    } else if (e.key === 'Enter') {
      const item = items[active];
      if (open && item !== undefined) {
        e.preventDefault();
        pick(item);
      }
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      } else if (query !== '') {
        setQuery('');
      }
    } else if (e.key === 'Home' && open) {
      e.preventDefault();
      setActive(items.length > 0 ? 0 : -1);
    } else if (e.key === 'End' && open) {
      e.preventDefault();
      setActive(items.length - 1);
    }
  };

  const activeItem = items[active];
  const optionId = (i: number) => `${listId}-opt-${i}`;
  const message =
    status === 'loading' ? 'Đang tìm…' : status === 'error' ? 'Không tìm thấy kết quả do lỗi kết nối. Thử lại sau.' : status === 'ready' && items.length === 0 ? emptyMessage : null;

  return (
    <div className="relative">
      <input
        ref={field}
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && activeItem !== undefined ? optionId(active) : undefined}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          run(e.target.value);
        }}
        onFocus={openList}
        onClick={openList}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className={controlClass}
        {...aria}
      />
      <div aria-live="polite" className="sr-only">
        {open && status === 'ready' ? `${items.length} kết quả` : ''}
      </div>
      {open && style && createPortal(
        <ul
          id={listId}
          role="listbox"
          style={style}
          className="z-60 animate-pop-in overflow-auto rounded-popover border border-line bg-surface p-1.5 text-ink shadow-pop"
        >
          {items.map((item, i) => (
            <li
              key={itemKey(item)}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(item); }}
              onMouseMove={() => setActive(i)}
              className={cn('flex min-h-touch cursor-pointer items-center rounded-control px-3 py-2 text-sm text-ink', i === active && 'bg-surface-3')}
            >
              {renderItem ? renderItem(item) : itemLabel(item)}
            </li>
          ))}
          {message && <li role="presentation" className="px-3 py-2 text-sm text-ink-muted">{message}</li>}
        </ul>,
        document.body,
      )}
    </div>
  );
}

/** Keeps results that match the query, prefix matches first, otherwise the server order. */
function rank<T>(found: ReadonlyArray<T>, q: string, label: (t: T) => string): ReadonlyArray<T> {
  if (q.trim() === '') return found;
  const matching = found.filter((t) => matchesQuery(q, label(t)));
  const lead = q.trim().toLowerCase();
  return matching
    .map((t, i) => ({ t, i, starts: label(t).toLowerCase().startsWith(lead) ? 0 : 1 }))
    .sort((a, b) => a.starts - b.starts || a.i - b.i)
    .map((x) => x.t);
}
