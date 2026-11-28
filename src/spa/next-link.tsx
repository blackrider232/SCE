// Browser-compatible replacement for `next/link` in the static Vite SPA.

import type { AnchorHTMLAttributes, MouseEvent } from 'react';
import { useRouter } from './next-navigation';
import { withBasePath } from './base-path';

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string | { pathname?: string; query?: Record<string, string> };
  prefetch?: boolean;
  replace?: boolean;
  scroll?: boolean;
}

function toHrefString(href: LinkProps['href']): string {
  if (typeof href === 'string') return href;
  const base = href.pathname ?? '/';
  if (!href.query) return base;
  const qs = new URLSearchParams(href.query).toString();
  return qs ? `${base}?${qs}` : base;
}

export default function Link({
  href,
  prefetch: _prefetch,
  replace,
  scroll,
  target,
  download,
  onClick,
  children,
  ...rest
}: LinkProps) {
  const router = useRouter();
  const rawHref = toHrefString(href);
  const fullHref = withBasePath(rawHref);
  const isExternal = /^[a-z][a-z0-9+.-]*:/i.test(rawHref) || rawHref.startsWith('//') || rawHref.startsWith('#');

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (
      e.defaultPrevented ||
      isExternal ||
      target === '_blank' ||
      download !== undefined ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0
    ) {
      return;
    }
    if (rawHref.startsWith('/')) {
      e.preventDefault();
      if (replace) router.replace(rawHref, { scroll });
      else router.push(rawHref, { scroll });
    }
  };

  return (
    <a href={fullHref} target={target} download={download} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
