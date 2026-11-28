// Bundles nas-backend/src/server.ts and nas-backend/src/migrate-from-v2.ts into standalone ESM
// artifacts under nas-backend/dist/, and copies SQL bootstrap + Supabase migrations to dist/sql/.

import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'nas-backend', 'dist');
const sqlOutDir = path.join(outDir, 'sql');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(sqlOutDir, { recursive: true });

const NEXT_STUBS = {
  'server-only': 'export {};',
  'next/dist/compiled/server-only': 'export {};',
  'next/server': `export const NextResponse = {
  json: () => { throw new Error('next/server is unused in NAS backend'); },
  redirect: () => { throw new Error('next/server is unused in NAS backend'); },
  next: () => { throw new Error('next/server is unused in NAS backend'); },
};`,
  'next/headers': `export const cookies = async () => ({ getAll: () => [], get: () => undefined, set: () => {}, delete: () => {} });
export const headers = async () => new Headers();`,
  'next/navigation': `export const redirect = (u) => { throw new Error('redirect:' + String(u)); };
export const notFound = () => { throw new Error('notFound'); };
export const useRouter = () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {}, prefetch: () => {} });
export const usePathname = () => '/';
export const useSearchParams = () => new URLSearchParams();
export const useParams = () => ({});`,
  'next/cache': `export const revalidatePath = () => {};
export const revalidateTag = () => {};`,
  'next/link': 'export default function Link() { return null; }',
  'next/image': 'export default function Image() { return null; }',
  'next/script': 'export default function Script() { return null; }',
  'next/font/google': `export const Inter = () => ({ className: '', variable: '', style: {} });`,
};

const aliasPlugin = {
  name: 'sce-nas-alias',
  setup(build) {
    build.onResolve(
      { filter: /^(server-only|next\/dist\/compiled\/server-only|next\/(server|headers|navigation|cache|link|image|script|font\/google))$/ },
      (args) => ({ path: args.path, namespace: 'sce-nas-stub' }),
    );
    build.onLoad({ filter: /.*/, namespace: 'sce-nas-stub' }, (args) => ({
      contents: NEXT_STUBS[args.path] ?? 'export {};',
      loader: 'js',
    }));
  },
};

const commonOptions = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  tsconfig: path.join(rootDir, 'tsconfig.json'),
  external: ['express', 'cors', 'pg', 'bcryptjs', 'jsonwebtoken', 'multer', 'isomorphic-dompurify'],
  plugins: [aliasPlugin],
  banner: {
    js: `import { createRequire as __sceCreateRequire } from 'node:module'; const require = __sceCreateRequire(import.meta.url);`,
  },
};

await esbuild.build({
  ...commonOptions,
  entryPoints: [path.join(rootDir, 'nas-backend', 'src', 'server.ts')],
  outfile: path.join(outDir, 'server.mjs'),
});

await esbuild.build({
  ...commonOptions,
  entryPoints: [path.join(rootDir, 'nas-backend', 'src', 'migrate-from-v2.ts')],
  outfile: path.join(outDir, 'migrate-from-v2.mjs'),
});

copyFileSync(
  path.join(rootDir, 'nas-backend', 'sql', '0000_nas_auth_bootstrap.sql'),
  path.join(sqlOutDir, '0000_nas_auth_bootstrap.sql'),
);

const migDir = path.join(rootDir, 'supabase', 'migrations');
const migFiles = readdirSync(migDir).filter((f) => /^\d{4,14}_.*\.sql$/.test(f)).sort();
for (const file of migFiles) {
  copyFileSync(path.join(migDir, file), path.join(sqlOutDir, file));
}

console.log(`Built nas-backend/dist (server.mjs, migrate-from-v2.mjs, and ${migFiles.length + 1} SQL files).`);
