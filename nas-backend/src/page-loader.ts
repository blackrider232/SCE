// Loads session gate, actor, RequestContext, and shared SPA route payloads directly from NAS PostgreSQL.

import type { Pool } from 'pg';
import type { Aal, Actor, Gate, RequestContext } from '@/core/auth';
import { gateFor } from '@/core/auth';
import { mfaEnforced } from '@/core/auth/mfa-policy';
import { parseHolidayRows, parseProfileRow } from '@/core/auth/profile';
import { buildWorkCalendar, nowInstant, type Holiday } from '@/core/dates';
import { supabaseDb } from '@/core/db';
import { postgresPgClient } from '@/core/db/postgres';
import { DEFAULT_SETTINGS, parseSettingsRow, type SystemSettings } from '@/core/settings';
import { loadBootstrapPayload, loadRouteData, type BootstrapPayload, type RoutePayload } from '../../src/spa/route-data';

export interface NasTokenClaims {
  sub: string;
  email: string;
  aal: Aal;
}

export interface LoadedNasSession {
  gate: Gate;
  ctx: RequestContext | null;
  actor: Actor | null;
  settings: SystemSettings;
  holidays: ReadonlyArray<Holiday>;
  mfaEnforced: boolean;
}

export async function loadNasSession(pool: Pool, token: NasTokenClaims | null): Promise<LoadedNasSession> {
  const service = postgresPgClient(pool, { role: 'service_role' });
  const [settingsRes, holidaysRes, flagRes] = await Promise.all([
    service.from('sce_tcsk_system_settings').select('*').eq('id', 1).maybeSingle(),
    service.from('sce_tcsk_holidays').select('*').order('holiday_date', { ascending: true }),
    pool.query<{ value: string }>(`select value from tcsk.flags where key = 'mfa_enforced' limit 1`),
  ]);

  const settings = settingsRes.data
    ? parseSettingsRow(settingsRes.data)
    : { ...DEFAULT_SETTINGS, version: 0 as SystemSettings['version'] };
  const holidays = parseHolidayRows(holidaysRes.data);
  const dbMfaOn = (flagRes.rows[0]?.value ?? 'on') !== 'off';
  const enforced = mfaEnforced() && dbMfaOn;

  if (!token?.sub) {
    return { gate: { kind: 'login' }, ctx: null, actor: null, settings, holidays, mfaEnforced: enforced };
  }

  const [profileRes, factorsRes] = await Promise.all([
    pool.query(`select to_jsonb(p) as _row from public.sce_tcsk_profiles p where p.id = $1::uuid limit 1`, [token.sub]),
    pool.query<{ cnt: number }>(
      `select count(*)::int as cnt from auth.mfa_factors where user_id = $1::uuid and factor_type = 'totp' and status = 'verified'`,
      [token.sub],
    ),
  ]);

  const rawProfile = profileRes.rows[0]?._row ?? null;
  const profile = rawProfile ? parseProfileRow(rawProfile) : null;
  const hasVerifiedTotp = (factorsRes.rows[0]?.cnt ?? 0) > 0;
  const aal: Aal = token.aal === 'aal2' ? 'aal2' : 'aal1';
  const gate = gateFor({ hasSession: true, profile, aal, hasVerifiedTotp });

  if (gate.kind !== 'ok' || !profile) {
    return { gate, ctx: null, actor: null, settings, holidays, mfaEnforced: enforced };
  }

  const actor: Actor = { profile, aal, hasVerifiedTotp };
  const userPg = postgresPgClient(pool, { role: 'authenticated', userId: profile.id, aal });
  const ctx: RequestContext = {
    actor,
    db: supabaseDb(userPg, actor),
    settings,
    calendar: buildWorkCalendar(holidays),
    now: nowInstant(),
  };

  return { gate, ctx, actor, settings, holidays, mfaEnforced: enforced };
}

export async function buildNasBootstrap(pool: Pool, token: NasTokenClaims | null): Promise<BootstrapPayload> {
  const session = await loadNasSession(pool, token);
  if (session.gate.kind !== 'ok' || !session.ctx) {
    return {
      gate: session.gate,
      app: null,
      mfaEnforced: session.mfaEnforced,
      badges: { pendingUsers: 0, dailyReports: 0 },
    };
  }
  return loadBootstrapPayload(session.ctx, session.holidays, session.mfaEnforced);
}

export async function buildNasRoutePayload(
  pool: Pool,
  token: NasTokenClaims | null,
  pathname: string,
  searchParams: Record<string, string | undefined>,
): Promise<{ status: number; payload: RoutePayload | { gate: Gate } }> {
  const session = await loadNasSession(pool, token);
  if (session.gate.kind !== 'ok' || !session.ctx) {
    return { status: 401, payload: { gate: session.gate } };
  }
  const payload = await loadRouteData(session.ctx, pathname, searchParams, session.mfaEnforced);
  return { status: payload.kind === 'not_found' ? 404 : 200, payload };
}
