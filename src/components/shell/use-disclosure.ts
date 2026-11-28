'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Open state of a masthead popover (app launcher, account menu). Esc closes it and returns focus to its button,
 * a pointer down outside `root` closes it, and so does a route change (the caller passes the pathname).
 */
export function useDisclosure(pathname: string): { open: boolean; setOpen: (v: boolean | ((p: boolean) => boolean)) => void; root: RefObject<HTMLDivElement | null> } {
  const [state, setState] = useState<{ open: boolean; at: string }>({ open: false, at: pathname });
  const root = useRef<HTMLDivElement>(null);
  // Closed again as soon as the page changes under it, without an effect.
  const open = state.open && state.at === pathname;

  const setOpen = (v: boolean | ((p: boolean) => boolean)) => setState((s) => {
    const prev = s.open && s.at === pathname;
    return { open: typeof v === 'function' ? v(prev) : v, at: pathname };
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setState((s) => ({ ...s, open: false }));
      root.current?.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setState((s) => ({ ...s, open: false }));
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  return { open, setOpen, root };
}
