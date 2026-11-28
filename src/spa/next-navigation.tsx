// Browser-compatible replacement for `next/navigation` in the static Vite SPA.

import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { stripBasePath, withBasePath } from './base-path';

export interface SpaRouterState {
  pathname: string;
  search: string;
  params: Record<string, string>;
  push: (href: string, options?: { scroll?: boolean }) => void;
  replace: (href: string, options?: { scroll?: boolean }) => void;
  back: () => void;
  refresh: () => void;
  prefetch: (href: string) => void;
}

const RouterContext = createContext<SpaRouterState | null>(null);

export class SpaRedirectError extends Error {
  constructor(public readonly to: string) {
    super(`NEXT_REDIRECT:${to}`);
    this.name = 'SpaRedirectError';
  }
}

export class SpaNotFoundError extends Error {
  constructor() {
    super('NEXT_NOT_FOUND');
    this.name = 'SpaNotFoundError';
  }
}

export function SpaRouterProvider({
  value,
  children,
}: {
  value: SpaRouterState;
  children: ReactNode;
}) {
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function usePathname(): string {
  const ctx = useContext(RouterContext);
  if (ctx) return ctx.pathname;
  if (typeof window !== 'undefined') return stripBasePath(window.location.pathname);
  return '/';
}

export function useSearchParams(): URLSearchParams {
  const ctx = useContext(RouterContext);
  const raw = ctx ? ctx.search : (typeof window !== 'undefined' ? window.location.search : '');
  return useMemo(() => new URLSearchParams(raw), [raw]);
}

export function useParams<T extends Record<string, string | string[]> = Record<string, string>>(): T {
  const ctx = useContext(RouterContext);
  return (ctx?.params ?? {}) as T;
}

export function useRouter() {
  const ctx = useContext(RouterContext);
  const fallbackPush = useCallback((href: string) => {
    if (typeof window !== 'undefined') window.location.assign(withBasePath(href));
  }, []);
  const fallbackReplace = useCallback((href: string) => {
    if (typeof window !== 'undefined') window.location.replace(withBasePath(href));
  }, []);
  const fallbackBack = useCallback(() => {
    if (typeof window !== 'undefined') window.history.back();
  }, []);
  const fallbackRefresh = useCallback(() => {
    if (typeof window !== 'undefined') window.location.reload();
  }, []);
  const noop = useCallback(() => {}, []);

  return useMemo(
    () => ({
      push: ctx?.push ?? fallbackPush,
      replace: ctx?.replace ?? fallbackReplace,
      back: ctx?.back ?? fallbackBack,
      refresh: ctx?.refresh ?? fallbackRefresh,
      prefetch: ctx?.prefetch ?? noop,
    }),
    [ctx, fallbackPush, fallbackReplace, fallbackBack, fallbackRefresh, noop],
  );
}

export function redirect(url: string): never {
  throw new SpaRedirectError(url);
}

export function permanentRedirect(url: string): never {
  throw new SpaRedirectError(url);
}

export function notFound(): never {
  throw new SpaNotFoundError();
}

export function useSelectedLayoutSegment(): string | null {
  return null;
}

export function useSelectedLayoutSegments(): string[] {
  return [];
}
