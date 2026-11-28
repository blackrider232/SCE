// In-browser Demo mode runtime powered by memoryDb() + all feature devSeeds.
// Lets Hoàng test the entire application immediately on GitHub Pages without connecting a NAS.

import type { Actor, RequestContext } from '@/core/auth';
import { parseHolidayRows } from '@/core/auth/profile';
import type { Instant, Uuid } from '@/core/brand';
import { commandLookup, runCommand } from '@/core/commands/pipeline';
import type { CommandId, CommandResult, InputOf, OutputOf } from '@/core/commands';
import { buildWorkCalendar, nowInstant, type Holiday } from '@/core/dates';
import { memoryDb, type Db } from '@/core/db';
import { DEV_ROLES, devActor, devIdentity, type DevRole } from '@/core/dev/mode';
import { DEFAULT_DEV_DEPARTMENT } from '@/core/dev/mode';
import { registry } from '@/core/registry';
import { getDemoRole, setDemoRole, type DemoRole } from '@/core/nas/connector';
import { DEFAULT_SETTINGS, parseSettingsRow, type SystemSettings } from '@/core/settings';
import { DEPARTMENTS, type DepartmentName } from '@/core/vocab';
import { featureServers } from '@/features/registry-server';
import { createHash } from './node-crypto-shim';
import { loadBootstrapPayload, loadRouteData, type BootstrapPayload, type RoutePayload } from './route-data';

type Rows = Array<Record<string, unknown>>;
type Seed = Readonly<Record<string, Rows>>;

const FIXED_HOLIDAYS: ReadonlyArray<[month: number, day: number, name: string]> = [
  [1, 1, 'Tết Dương lịch'],
  [4, 30, 'Ngày Giải phóng miền Nam'],
  [5, 1, 'Ngày Quốc tế Lao động'],
  [9, 2, 'Quốc khánh'],
];

function stableId<E extends string>(entity: E, key: string): Uuid<E> {
  const h = createHash('sha256').update(`sce-spa-demo|${entity}|${key}`).digest('hex');
  const v = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
  return v as Uuid<E>;
}

function createBaseSeed(): Seed {
  const at = '2026-01-01T00:00:00.000Z';
  const pad = (n: number) => String(n).padStart(2, '0');
  const profiles: Rows = [];
  const seen = new Set<string>();
  for (const role of DEV_ROLES) {
    const actor = devActor(devIdentity(role, DEFAULT_DEV_DEPARTMENT));
    if (seen.has(actor.profile.id)) continue;
    seen.add(actor.profile.id);
    profiles.push({
      id: actor.profile.id,
      email: actor.profile.email,
      fullname: actor.profile.fullname,
      role: actor.profile.role,
      department: actor.profile.department,
      status: actor.profile.status,
      is_active: actor.profile.status === 'active',
      created_at: at,
      updated_at: at,
    });
  }
  return {
    sce_tcsk_departments: DEPARTMENTS.map((d, i) => ({
      name: d.name,
      code: d.code,
      short_name: d.shortName,
      duty: d.duty,
      self_registerable: d.selfRegisterable,
      can_chair_events: d.canChairEvents,
      sort: i + 1,
    })),
    sce_tcsk_system_settings: [
      {
        id: 1,
        agency_name: DEFAULT_SETTINGS.agencyName,
        agency_short_name: DEFAULT_SETTINGS.agencyShortName,
        parent_agency: DEFAULT_SETTINGS.parentAgency,
        daily_report_threshold_days: DEFAULT_SETTINGS.dailyReportThresholdDays,
        field_presence_hours: DEFAULT_SETTINGS.fieldPresenceHours,
        guest_quota_percent: DEFAULT_SETTINGS.guestQuotaPercent,
        badge_quota_percent: DEFAULT_SETTINGS.badgeQuotaPercent,
        google_client_id: DEFAULT_SETTINGS.googleClientId,
        version: 1,
        updated_at: at,
        updated_by: null,
      },
    ],
    sce_tcsk_holidays: [2026, 2027].flatMap((y) =>
      FIXED_HOLIDAYS.map(([m, d, name]) => ({
        holiday_date: `${y}-${pad(m)}-${pad(d)}`,
        name,
        kind: 'holiday',
        updated_at: at,
        updated_by: null,
      })),
    ),
    sce_tcsk_profiles: profiles,
  };
}

let seedStore: Seed | null = null;
let readyPromise: Promise<Seed> | null = null;
const lookup = commandLookup(featureServers);

async function ensureSeed(): Promise<Seed> {
  if (seedStore && readyPromise) return readyPromise;
  const seed = createBaseSeed();
  seedStore = seed;
  readyPromise = (async () => {
    const admin = devActor(devIdentity('admin'));
    const adminDb = memoryDb(seed, admin);
    const as = (role: DevRole, department?: DepartmentName): Db => memoryDb(seed, devActor(devIdentity(role, department)));
    const actor = (role: DevRole, department?: DepartmentName): Actor => devActor(devIdentity(role, department));
    const now = '2026-11-10T02:00:00.000Z' as Instant;
    interface DemoSeedHelpers {
      as(role: DevRole, department?: DepartmentName): Db;
      actor(role: DevRole, department?: DepartmentName): Actor;
      id<E extends string>(entity: E, key: string): Uuid<E>;
      now: Instant;
    }
    const helpers: DemoSeedHelpers = { as, actor, id: stableId, now };
    for (const manifest of registry.manifests) {
      const server = featureServers[manifest.key] as { devSeed?: (db: Db, h: DemoSeedHelpers) => Promise<void> };
      if (typeof server.devSeed === 'function') {
        await server.devSeed(adminDb, helpers);
      }
    }
    return seed;
  })();
  return readyPromise;
}

export async function resetDemoDatabase(): Promise<void> {
  seedStore = null;
  readyPromise = null;
  await ensureSeed();
}

export function switchDemoRole(role: DemoRole): void {
  setDemoRole(role);
}

async function demoContext(): Promise<{ ctx: RequestContext; holidays: ReadonlyArray<Holiday> }> {
  const seed = await ensureSeed();
  const role = getDemoRole();
  const actor = devActor(devIdentity(role, role === 'dept_leader' || role === 'user' ? DEFAULT_DEV_DEPARTMENT : undefined));
  const db = memoryDb(seed, actor);
  const rawSettings = await db.rpc('sce_tcsk_get_settings' as never, {} as never).catch(() => null);
  const settings: SystemSettings = rawSettings
    ? (parseSettingsRow(rawSettings as never) ?? { ...DEFAULT_SETTINGS, version: 1 as SystemSettings['version'] })
    : { ...DEFAULT_SETTINGS, version: 1 as SystemSettings['version'] };
  const rawHolidays = (seed.sce_tcsk_holidays ?? []) as ReadonlyArray<Record<string, unknown>>;
  const holidays = parseHolidayRows(rawHolidays);
  return {
    ctx: {
      actor,
      db,
      settings,
      calendar: buildWorkCalendar(holidays),
      now: nowInstant(),
    },
    holidays,
  };
}

export async function demoBootstrap(): Promise<BootstrapPayload> {
  const { ctx, holidays } = await demoContext();
  return loadBootstrapPayload(ctx, holidays, false);
}

export async function demoLoadPage(
  pathname: string,
  searchParams: Record<string, string | undefined>,
): Promise<RoutePayload> {
  const { ctx } = await demoContext();
  return loadRouteData(ctx, pathname, searchParams, false);
}

export async function demoDispatch<K extends CommandId>(
  id: K,
  input: InputOf<K>,
): Promise<CommandResult<OutputOf<K>>> {
  const { ctx } = await demoContext();
  return (await runCommand(ctx, lookup, id, input)) as CommandResult<OutputOf<K>>;
}
