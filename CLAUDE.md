# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Vietnamese event-management tool for the Hà Nội investment-promotion centre (SCE), a Next.js 16 App Router + React 19 + TypeScript strict + Tailwind 4 rewrite of a legacy single-file app (`legacy/`, frozen reference, never edit) on Supabase. UI copy is Vietnamese.

`AGENTS.md` warns that this Next.js version has breaking changes: read the relevant guide in `node_modules/next/dist/docs/` before writing Next-specific code. Notably, `middleware` is now `src/proxy.ts`.

The authoritative design is `docs/architecture/design.md`. Product defaults that modules must not re-decide are in `docs/rewrite/decisions.md`, UI rules in `docs/rewrite/ui-rules.md`, dev runtime in `docs/rewrite/dev-runtime.md`, and per-module specs and status in `docs/rewrite/{spec,status}/`.

## Design reference

The UI follows **HanoiWork**, the UBND TP Hà Nội digital workspace (SCE sits under UBND TP): white top bar with the apps as icon tabs, a Hanoi-blue hero with white icon tiles on the home screen, white rounded cards with a green "Xem tất cả" link, a light left rail inside each app. The rules, tokens and file map are in `docs/rewrite/ui-rules.md` ("Visual style: HanoiWork" and "Screen layout (enterprise)"). Apps of the ERP platform are declared in `src/components/shell/apps.ts`. Follow them for every new screen.

## Commands

Package manager is pnpm (Node >= 22).

```
pnpm dev                          # next dev (needs Supabase env in .env.local)
SCE_DEV_MEMORY=1 pnpm dev         # whole app on an in-memory DB, no secrets; /dev/role switches actor, /dev/kit is the UI gallery
pnpm dev:env                      # next dev with Infisical dev secrets (pnpm check:env [env] lists missing names)
pnpm build                        # next build --webpack (Serwist PWA needs webpack)
pnpm lint                         # eslint, also enforces architecture boundaries (see below)
pnpm typecheck                    # next typegen + tsc --noEmit
pnpm test                         # vitest run (jsdom)
pnpm vitest run src/features/guests/__tests__/rsvp.test.ts   # one file
pnpm vitest run -t "name fragment"                           # one test by name
pnpm verify:sql                   # applies supabase/migrations twice on PGlite, checks RLS and functions
pnpm check:contract               # parallel-work contract checks (see below)
pnpm tsx scripts/check-ui.ts      # emoji, Vietnamese tone-mark spelling, kit-specimen coverage
pnpm tsx scripts/gen-palette.ts [seed]    # derive the light core colours (primary, hover, ink, canvas) from one seed colour
pnpm tsx scripts/gen-permissions-sql.ts   # regenerate 0004_permissions_seed.sql after changing any manifest permission
pnpm tsx scripts/import-legacy.ts --dry-run --source file <export.json>   # legacy blob import
```

## Architecture

### Layers

- `src/core/*` is the frozen foundation (db, auth, commands, permissions, registry, dates, text, settings, vocab, checkin-code, prefs). Feature work imports it and does not edit it. `src/core/README.md` maps each module to its design sketch in `docs/architecture/types/`.
- `src/features/<key>/` is one directory per feature: `core`, `progress`, `templates`, `guests`, `venue`, `directory`, `comms`, `live`, `reports`, `documents` (the Quản lý văn bản app, which talks to the QLVB agent on the officer's computer; see `docs/rewrite/status/documents.md`), `tasks` (the Theo dõi nhiệm vụ app; `docs/rewrite/status/tasks.md`) and `bidding` (the Quản lý đấu thầu app; `docs/rewrite/status/bidding.md`). Each has `manifest.ts` (pure data), `slots.tsx`, `contract.ts` (frozen types), `index.ts` (client-safe), `server/index.ts` (server-only: `commands`, `legacyImporter`, optional `devSeed`), plus `domain/`, `components/`, `__tests__/`. The three registry files (`registry.ts`, `registry-slots.ts`, `registry-server.ts`) list every feature once.
- `src/app/` routes are thin: `(auth)`, `(app)` (shell), `(print)`, `api/cron/rsvp-sync`, and dev-only `dev/*` (404 in production). `src/components/ui` is the shared kit, `src/components/shell` the app shell.
- Print pages live one segment deeper (`(print)/.../print/page.tsx`) because they cannot share a URL with the app page. See `src/features/README.md`.

### Data access: `Db` / `Table`

All data goes through `ctx.db.table(defineTable(...))` from `requestContext()` (`@/core/auth/server`), which is the only way to get a `Db`, and it enforces the auth gate. Production uses a user-scoped Supabase client so Postgres RLS applies. Tests and `SCE_DEV_MEMORY=1` use `memoryDb`, which emulates RLS and reads tables, defaults, unique keys, FKs and `register_table` policies out of `supabase/migrations`. It does not run CHECK constraints, restrictive policies or triggers: mirror them with `declareGuard` and prove the real thing on PGlite (`sql.test.ts` files).

Optimistic concurrency uses a `version` column. Managed columns (`id`, `version`, `created_*`, `updated_*`) are set by the `tcsk.stamp()` trigger. Table names are `sce_tcsk_*`.

### Writes: commands only

There is exactly one server action, `dispatch` in `src/core/commands/dispatch.ts`, and the only `'use server'` file. Every mutation is a command declared with `defineCommands('<key>', {...})` in a feature's `server/commands.ts`, with ids `<key>.<verb>`. The pipeline runs parse (zod) → gate → authorize (permission + event) → `run` → audit → result with optional `inverse` (undo). Features call each other's commands through `ctx.call('<other>.<verb>', input)` and never write another feature's tables. Audit rows are written by the pipeline through a service-role writer that feature code never receives. A command that fails partway throws `CommandError(kind, msg, undefined, auditEntry)` so the audit row records what stuck (see `src/features/README.md`). Client components call commands with `useCommand()`. The `@/core/commands` entry must stay free of dispatch/registry/`next/headers` imports to avoid an import cycle.

New command ids must be declared in a `CommandMap` declaration-merging block under `src/features/<key>/` in the exact form `check:contract` parses.

### Auth and RBAC

One permission matrix, declared per feature in `manifest.ts` (`PermissionDef` with per-role `all | department | assigned | none`, optional `requiresAal2`; `assigned` is department match plus membership of the event: its creator or the account of one of its steps), drives the sidebar, proxy route guard, UI hiding (`can()`), the generated SQL seed (`0004_permissions_seed.sql`, kept in sync by `check:contract`) and Postgres policies (`tcsk.has_perm`, `tcsk.has_event_perm`). `gateFor()` in `src/core/auth` is shared by `src/proxy.ts` (redirects) and `requestContext()` (enforcement). Admin and leader roles require TOTP (AAL2). Role, department and status change only through SQL functions that re-check permission and audit. No email-pattern admin logic exists.

### Migrations

`supabase/migrations/` is applied in filename order. Foundation files are `000N_*.sql`. Feature files are `YYYYMMDDHHMM_<featurekey>_*.sql` and must be idempotent (`verify:sql` applies everything twice). `docs/architecture/sql/` holds copies of the foundation files.

### Conventions enforced by lint, tests or `check:contract`

- No `@supabase/*` imports outside `src/core/db` and `src/core/auth`. Import another feature only via `@/features/<key>` or `@/features/<key>/server`. Import the kit only from `@/components/ui` (no deep imports, no `lucide-react`; use `<Icon name>`).
- Colour only through token classes defined in `globals.css` (no palette classes, hex, or arbitrary `[..]` values in features and app). No emoji. Do not render `<main>` or `<h1>` (the shell owns them). No `dangerouslySetInnerHTML` (use the kit `<RichHtml>` with `SanitizedHtml`). `localStorage` only via `@/core/prefs`.
- Dates are plain `YYYY-MM-DD` in `Asia/Ho_Chi_Minh` via `@/core/dates`. Never `new Date('YYYY-MM-DD')` or `toISOString().slice(...)`.
- Vietnamese tone marks use the old style: Xóa, Hủy, Khóa, Hòa, Thủy.
- `check:contract` also verifies that every page under `src/app` is covered by exactly one manifest route, that permission keys and command ids carry their feature prefix, and that `0004_permissions_seed.sql` is not stale.
- Environment variables: see `.env.example` and `docs/rewrite/env-infisical.md`. All three Infisical environments currently point at one Supabase project.
- `next.config.ts` sets a strict CSP, a 2 MB server-action body limit (sized for guest batches) and wraps production builds in Serwist.
