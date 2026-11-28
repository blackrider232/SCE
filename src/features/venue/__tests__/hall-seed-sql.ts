// Renders the hall catalog seed migrations from DEFAULT_HALL_TEMPLATES, so the
// SQL and the typed table cannot drift (hall-seed.test.ts compares them).

import { DEFAULT_HALL_TEMPLATES } from '../domain/default-halls';
import { defaultHallId } from '../server/default-hall-ids';

export const HALL_SEED_MIGRATION = 'supabase/migrations/202611040900_venue_hall_templates_seed.sql';
export const HALL_V2_MIGRATION = 'supabase/migrations/202611290300_venue_halls_v2_layout_and_catalog.sql';

const literal = (s: string) => `'${s.replace(/'/g, "''")}'`;

export function renderHallSeedSql(): string {
  const rows = DEFAULT_HALL_TEMPLATES.map((t) =>
    `  (${[defaultHallId(t.legacyId), t.legacyId, t.name, t.location, t.description].map(literal).join(', ')}, ${literal(JSON.stringify(t.zones))}::jsonb)`,
  );
  return [
    '-- 202611040900_venue_hall_templates_seed.sql',
    '-- Generated from src/features/venue/domain/default-halls.ts by',
    '-- `pnpm tsx src/features/venue/__tests__/generate-hall-seed.ts`. Do not edit by hand.',
    '-- The issued hall catalog: reference data, not demo data (m4b §2, decision 13).',
    '-- Ids are the uuid v5 the legacy importer derives from the legacy ids, so an',
    '-- import of hallTemplates converges on these rows. Rows that exist are kept.',
    'insert into public.sce_tcsk_hall_templates (id, legacy_id, name, location, description, zones) values',
    `${rows.join(',\n')}`,
    'on conflict do nothing;',
    '',
  ].join('\n');
}

export function renderHallV2MigrationSql(): string {
  const keepIds = DEFAULT_HALL_TEMPLATES.map((t) => literal(defaultHallId(t.legacyId))).join(', ');
  const rows = DEFAULT_HALL_TEMPLATES.map((t) =>
    `  (${[defaultHallId(t.legacyId), t.legacyId, t.name, t.location, t.description].map(literal).join(', ')}, ${literal(JSON.stringify(t.zones))}::jsonb, ${literal(JSON.stringify(t.layoutConfig))}::jsonb)`,
  );
  return [
    '-- 202611290300_venue_halls_v2_layout_and_catalog.sql',
    '-- Generated from src/features/venue/domain/default-halls.ts by',
    '-- `pnpm tsx src/features/venue/__tests__/generate-hall-seed.ts`. Do not edit by hand.',
    '-- Adds layout_config (2-floor & stage/equipment fixtures) and replaces the issued catalog with',
    '-- the 2 neutral halls (NCC & UBND TP Tầng 3) without pre-assigned delegate groups.',
    '',
    "alter table public.sce_tcsk_hall_templates add column if not exists layout_config jsonb not null default '{}'::jsonb;",
    "alter table public.sce_tcsk_event_halls add column if not exists layout_config jsonb not null default '{}'::jsonb;",
    '',
    `delete from public.sce_tcsk_hall_templates where id not in (${keepIds});`,
    '',
    'insert into public.sce_tcsk_hall_templates (id, legacy_id, name, location, description, zones, layout_config) values',
    `${rows.join(',\n')}`,
    'on conflict (id) do update set',
    '  legacy_id = excluded.legacy_id,',
    '  name = excluded.name,',
    '  location = excluded.location,',
    '  description = excluded.description,',
    '  zones = excluded.zones,',
    '  layout_config = excluded.layout_config,',
    '  updated_at = now();',
    '',
  ].join('\n');
}
