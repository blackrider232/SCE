// Server-only (the import below fails a client build). The one module that holds the service-role client, and it never
// exports it. Supports either Supabase service-role OR stock PostgreSQL via DATABASE_URL (Synology NAS).

import 'next/dist/compiled/server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import bcrypt from 'bcryptjs';
import { Pool } from 'pg';
import { newId, type Email, type UserId, type Version } from '@/core/brand';
import { buildWorkCalendar, nowInstant } from '@/core/dates';
import { DbError, supabaseDb, type AuditWriter, type Db } from '@/core/db';
import { memoryAuditWriter, supabaseAuditWriter } from '@/core/db/audit-writers';
import { postgresPgClient } from '@/core/db/postgres';
import { translatePgError, type PgClient } from '@/core/db/supabase';
import { devActor, devIdentity, devMemoryEnabled } from '@/core/dev/mode';
import { devContext, devDb } from '@/core/dev/runtime';
import { systemGrant, type SystemJob } from '@/core/permissions';
import { DEFAULT_SETTINGS, parseSettingsRow } from '@/core/settings';
import type { DepartmentName } from '@/core/vocab';
import { requireSupabaseEnv } from './env';
import type { Actor, RequestContext } from './index';
import { parseHolidayRows } from './profile';
import { memoryRunClaims, systemActor } from './system';

let service: SupabaseClient | null = null;
let pgPool: Pool | null = null;

function isDirectPostgres(): boolean {
  return Boolean(process.env.DATABASE_URL) && !process.env.SUPABASE_SERVICE_ROLE_KEY;
}

export function getNasPgPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new DbError('unavailable', { table: 'database_url' });
  pgPool ??= new Pool({ connectionString, max: 15 });
  return pgPool;
}

function serviceClient(): SupabaseClient {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new DbError('unavailable', { table: 'service_role' });
  service ??= createClient(requireSupabaseEnv().url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return service;
}

function servicePgClient(): PgClient {
  if (isDirectPostgres()) {
    return postgresPgClient(getNasPgPool(), { role: 'service_role' });
  }
  return serviceClient() as unknown as PgClient;
}

export function commandAuditWriter(db: Db): AuditWriter | null {
  if (devMemoryEnabled()) return memoryAuditWriter(db);
  if (process.env.SUPABASE_SERVICE_ROLE_KEY || isDirectPostgres()) {
    return supabaseAuditWriter(servicePgClient);
  }
  return null;
}

export async function createAuthUser(input: {
  email: Email;
  password: string;
  fullname: string;
  department: DepartmentName | null;
}): Promise<UserId> {
  if (isDirectPostgres()) {
    const id = newId<'User'>();
    const hash = await bcrypt.hash(input.password, 10);
    const meta = JSON.stringify({ fullname: input.fullname, department: input.department });
    try {
      await getNasPgPool().query(
        `insert into auth.users (id, email, password_hash, raw_user_meta_data)
         values ($1::uuid, lower($2::text), $3::text, $4::jsonb)`,
        [id, input.email, hash, meta],
      );
      return id;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === '23505') throw new DbError('constraint', { table: 'auth.users', constraint: 'email_exists' });
      throw new DbError('unavailable', { table: 'auth.users' });
    }
  }

  const { data, error } = await serviceClient().auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { fullname: input.fullname, department: input.department },
  });
  if (error || !data.user) {
    if (error?.code === 'email_exists' || error?.status === 422) {
      throw new DbError('constraint', { table: 'auth.users', constraint: 'email_exists' });
    }
    throw new DbError('unavailable', { table: 'auth.users' });
  }
  return data.user.id as UserId;
}

export function systemAuditWriter(job: SystemJob, db: Db): AuditWriter | null {
  const checked = (write: AuditWriter): AuditWriter => async (actor, row) => {
    if (actor.system !== job || systemGrant(job, row.command) !== row.perm) {
      throw new DbError('forbidden', { table: 'sce_tcsk_audit_logs' });
    }
    await write(actor, row);
  };
  const memory = memoryAuditWriter(db);
  if (memory) return checked((actor, row) => memory(serviceStandIn(actor), row));
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY && !isDirectPostgres()) return null;
  return checked(async (_actor, row) => {
    const { error, status } = await servicePgClient().rpc('sce_tcsk_audit_system', {
      job,
      command: row.command,
      perm: row.perm,
      action: row.action,
      summary: row.summary,
      event_id: row.eventId,
      entity: row.entity,
      entity_id: row.entityId,
    });
    if (error) throw translatePgError(error, status, 'sce_tcsk_audit_logs');
  });
}

const serviceStandIn = (system: Actor): Actor => ({
  profile: { ...system.profile, role: 'admin' },
  aal: 'aal2',
  hasVerifiedTotp: true,
});

const devRunClaims = memoryRunClaims();

export async function startSystemRun(job: SystemJob): Promise<boolean> {
  if (devMemoryEnabled()) return devRunClaims(job);
  const { data, error, status } = await servicePgClient().rpc('sce_tcsk_start_system_run', { job });
  if (error) throw translatePgError(error, status, 'sce_tcsk_audit_logs');
  return data === true;
}

export async function systemContext(job: SystemJob): Promise<RequestContext | null> {
  const actor = systemActor(job);
  if (devMemoryEnabled()) {
    const dev = await devContext(devIdentity('admin'));
    if (!dev.ok) return null;
    return {
      actor,
      db: await devDb(devActor(devIdentity('admin'))),
      settings: dev.settings,
      calendar: buildWorkCalendar(dev.holidays),
      now: nowInstant(),
    };
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY && !isDirectPostgres()) return null;
  const client = servicePgClient();
  const [settingsRes, holidaysRes] = await Promise.all([
    client.from('sce_tcsk_system_settings').select('*').eq('id', 1).maybeSingle(),
    client.from('sce_tcsk_holidays').select('*').order('holiday_date', { ascending: true }),
  ]);
  if (settingsRes.error || holidaysRes.error) throw new Error('settings or holidays read failed');
  const settings = settingsRes.data ? parseSettingsRow(settingsRes.data) : { ...DEFAULT_SETTINGS, version: 0 as Version };
  return {
    actor,
    db: supabaseDb(client, actor),
    settings,
    calendar: buildWorkCalendar(parseHolidayRows(holidaysRes.data)),
    now: nowInstant(),
  };
}
