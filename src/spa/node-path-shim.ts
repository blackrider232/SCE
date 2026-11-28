// Minimal browser shim for node:path used by memoryDb().

export function join(...parts: string[]): string {
  return parts.filter(Boolean).join('/').replace(/\/+/g, '/');
}

export function resolve(...parts: string[]): string {
  return join(...parts);
}

export function basename(p: string): string {
  return String(p).split(/[\\/]/).pop() ?? '';
}

export function dirname(p: string): string {
  const parts = String(p).split(/[\\/]/);
  parts.pop();
  return parts.join('/') || '/';
}
