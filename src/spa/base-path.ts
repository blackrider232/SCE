/// <reference types="vite/client" />

/** Returns configured SPA base path without trailing slash ('' at root, '/SCE' on GitHub Pages). */
export function getBasePath(): string {
  const raw = import.meta.env.BASE_URL || '/';
  const cleaned = raw.replace(/\/+$/, '');
  return cleaned === '/' ? '' : cleaned;
}

/** Strips basePath prefix from a browser pathname, always returning a leading '/' app route. */
export function stripBasePath(pathname: string): string {
  const base = getBasePath();
  let stripped = pathname || '/';
  if (base && (stripped === base || stripped.startsWith(`${base}/`))) {
    stripped = stripped.slice(base.length) || '/';
  }
  return stripped.startsWith('/') ? stripped : `/${stripped}`;
}

/** Prefixes an internal '/...' route with basePath for href/history APIs; external URLs pass through unchanged. */
export function withBasePath(href: string): string {
  if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//') || href.startsWith('#')) {
    return href;
  }
  const base = getBasePath();
  if (!base) return href;
  if (href === base || href.startsWith(`${base}/`)) return href;
  return href.startsWith('/') ? `${base}${href}` : `${base}/${href}`;
}
