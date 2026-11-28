/// <reference types="vite/client" />
// Browser shim for node:fs & node:fs/promises supplying migration SQL files bundled at build time
// so memoryDb() works inside GitHub Pages Demo mode without filesystem access.

const rawMigrations = import.meta.glob('/supabase/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const filesByName = new Map<string, string>();
for (const [fullPath, sql] of Object.entries(rawMigrations)) {
  const base = fullPath.split('/').pop() ?? fullPath;
  filesByName.set(base, sql);
}

export function readdirSync(): string[] {
  return [...filesByName.keys()].sort();
}

export function readFileSync(filePath: string): string {
  const base = String(filePath).split(/[\\/]/).pop() ?? '';
  return filesByName.get(base) ?? '';
}

export function existsSync(filePath: string): boolean {
  const base = String(filePath).split(/[\\/]/).pop() ?? '';
  return filesByName.has(base);
}

export const promises = {
  async readFile(filePath: string): Promise<string> {
    return readFileSync(filePath);
  },
};

export async function readFile(filePath: string): Promise<string> {
  return readFileSync(filePath);
}
