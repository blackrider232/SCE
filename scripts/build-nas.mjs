// Bundles nas-backend/src/server.ts and nas-backend/src/migrate-from-v2.ts into standalone ESM
// artifacts under nas-backend/dist/, and copies SQL bootstrap + Supabase migrations to dist/sql/.

import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'nas-backend', 'dist');
const sqlOutDir = path.join(outDir, 'sql');
const serverOnlyEmpty = require.resolve('next/dist/compiled/server-only/empty.js');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(sqlOutDir, { recursive: true });

const aliasPlugin = {
  name: 'sce-nas-alias',
  setup(build) {
    build.onResolve({ filter: /^next\/dist\/compiled\/server-only$/ }, () => ({ path: serverOnlyEmpty }));
    build.onResolve({ filter: /^server-only$/ }, () => ({ path: serverOnlyEmpty }));
  },
};

const commonOptions = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  tsconfig: path.join(rootDir, 'tsconfig.json'),
  external: ['express', 'cors', 'pg', 'bcryptjs', 'jsonwebtoken', 'multer'],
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
