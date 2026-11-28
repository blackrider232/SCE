import { fileURLToPath } from 'node:url';
import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const require = createRequire(import.meta.url);
const rootDir = fileURLToPath(new URL('.', import.meta.url));
const serverOnlyEmpty = require.resolve('next/dist/compiled/server-only/empty.js');
const dispatchClientPath = path.join(rootDir, 'src', 'spa', 'dispatch-client.ts');
const adminStubPath = path.join(rootDir, 'src', 'spa', 'admin-browser-stub.ts');

function normalizeBase(raw?: string): string {
  const b = (raw || '/').trim();
  if (!b || b === '/') return '/';
  const withLead = b.startsWith('/') ? b : `/${b}`;
  return withLead.endsWith('/') ? withLead : `${withLead}/`;
}

function sceSpaResolverPlugin(): Plugin {
  return {
    name: 'sce-spa-resolver',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === '@/core/commands/dispatch') return dispatchClientPath;
      if (importer && /src[\\/]core[\\/]commands[\\/]client\.tsx?$/.test(importer) && source === './dispatch') {
        return dispatchClientPath;
      }
      if (source === '@/core/auth/admin' || source === '@/core/auth/server') return adminStubPath;
      if (importer && /src[\\/]core[\\/]commands[\\/].*\.tsx?$/.test(importer) && source === '@/core/auth/server') {
        return adminStubPath;
      }
      return null;
    },
  };
}

function githubPagesPostBuildPlugin(): Plugin {
  let outDir = path.join(rootDir, 'dist');
  return {
    name: 'sce-github-pages-fallback',
    configResolved(cfg) {
      outDir = path.resolve(rootDir, cfg.build.outDir);
    },
    closeBundle() {
      const idx = path.join(outDir, 'index.html');
      const f404 = path.join(outDir, '404.html');
      const nojekyll = path.join(outDir, '.nojekyll');
      if (existsSync(idx)) {
        copyFileSync(idx, f404);
      }
      writeFileSync(nojekyll, '');
    },
  };
}

export default defineConfig({
  base: normalizeBase(process.env.VITE_BASE_PATH),
  plugins: [sceSpaResolverPlugin(), react(), githubPagesPostBuildPlugin()],
  resolve: {
    alias: [
      { find: /^next\/navigation$/, replacement: path.join(rootDir, 'src', 'spa', 'next-navigation.tsx') },
      { find: /^next\/link$/, replacement: path.join(rootDir, 'src', 'spa', 'next-link.tsx') },
      { find: /^next\/image$/, replacement: path.join(rootDir, 'src', 'spa', 'next-image.tsx') },
      { find: /^next\/dist\/compiled\/server-only$/, replacement: serverOnlyEmpty },
      { find: /^server-only$/, replacement: serverOnlyEmpty },
      { find: /^node:fs(\/promises)?$/, replacement: path.join(rootDir, 'src', 'spa', 'node-fs-shim.ts') },
      { find: /^node:path$/, replacement: path.join(rootDir, 'src', 'spa', 'node-path-shim.ts') },
      { find: /^node:crypto$/, replacement: path.join(rootDir, 'src', 'spa', 'node-crypto-shim.ts') },
      { find: /^@\/core\/commands\/dispatch$/, replacement: dispatchClientPath },
      { find: /^@\/core\/auth\/admin$/, replacement: adminStubPath },
      { find: /^@\/core\/auth\/server$/, replacement: adminStubPath },
      { find: '@', replacement: path.join(rootDir, 'src') },
    ],
  },
  define: {
    'process.env.SCE_NAS_SPA': JSON.stringify('1'),
    'process.env.SCE_DEV_MEMORY': JSON.stringify(''),
    'process.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(''),
    'process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(''),
    'process.env.MFA_ENFORCED': JSON.stringify(process.env.MFA_ENFORCED ?? 'false'),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
});
