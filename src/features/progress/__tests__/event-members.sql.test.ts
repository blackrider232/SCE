// @vitest-environment node
// The `assigned` grant on real Postgres (PGlite): a chuyên viên sees and works on an event only as its creator or
// through a step of their own, and tcsk.steps_guard_assigned holds the step's account and done state against direct
// API writes. memoryDb emulates the policies but runs no trigger. The prelude stubs Supabase as scripts/verify-sql.mjs does.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const sqlDir = join(process.cwd(), 'supabase', 'migrations');
const XTDT = 'Phòng Xúc tiến đầu tư';
const ADMIN = '00000000-0000-0000-0000-0000000000a0';
const VIEN = '00000000-0000-0000-0000-0000000000a1';
const OTHER = '00000000-0000-0000-0000-0000000000a2';
const HEAD = '00000000-0000-0000-0000-0000000000a3';
let db: PGlite;
let eventId: string;
let secondEvent: string;
let groupId: string;
let mine: string;
let notMine: string;

async function as<T>(user: string, aal: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated`);
  await db.exec(`select set_config('request.jwt.claim.sub', '${user}', false), set_config('request.jwt.claims', '{"sub":"${user}","aal":"${aal}"}', false)`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false)`);
  }
}
const q = (sql: string) => db.query<Record<string, unknown>>(sql);
const asVien = (sql: string) => as(VIEN, 'aal1', () => q(sql));
const asOther = (sql: string) => as(OTHER, 'aal1', () => q(sql));
const asHead = (sql: string) => as(HEAD, 'aal1', () => q(sql));
const eventsSeenBy = async (user: string) => (await as(user, 'aal1', () => q(`select name from public.sce_tcsk_events order by name`))).rows.map((r) => r.name);
const newStep = (event: string, group: string, name: string, extra = '') =>
  `insert into public.sce_tcsk_steps (event_id, group_id, name${extra ? `, ${extra.split('=')[0]}` : ''}) values ('${event}', '${group}', '${name}'${extra ? `, ${extra.split('=')[1]}` : ''}) returning id`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, status text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to authenticated, anon;
    grant execute on all functions in schema auth to authenticated, anon;
    grant usage on schema public to authenticated, anon, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create publication supabase_realtime;
  `);
  for (const f of readdirSync(sqlDir).filter((n) => /^\d{4,14}_.*\.sql$/.test(n)).sort()) await db.exec(readFileSync(join(sqlDir, f), 'utf8'));
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${ADMIN}', 'admin@x.vn', '{}'),
      ('${VIEN}', 'vien@x.vn', '{"department":"${XTDT}"}'),
      ('${OTHER}', 'other@x.vn', '{"department":"${XTDT}"}'),
      ('${HEAD}', 'head@x.vn', '{"department":"${XTDT}"}');
    update public.sce_tcsk_profiles set status = 'active' where id <> '${ADMIN}';
    update public.sce_tcsk_profiles set fullname = 'Trần Văn Viên' where id = '${VIEN}';
  `);
  await as(ADMIN, 'aal2', () => q(`select public.sce_tcsk_set_profile_role('${HEAD}', 'dept_leader')`));

  eventId = (await asHead(`insert into public.sce_tcsk_events (name, type, event_date, department) values ('HN có bước giao', 'hoi_nghi', '2026-12-15', '${XTDT}') returning id`)).rows[0]!.id as string;
  secondEvent = (await asHead(`insert into public.sce_tcsk_events (name, type, event_date, department) values ('HN không giao ai', 'hoi_nghi', '2026-12-16', '${XTDT}') returning id`)).rows[0]!.id as string;
  groupId = (await asHead(`insert into public.sce_tcsk_task_groups (event_id, phase, name) values ('${eventId}', 'phase_prepare', 'Nhóm 1') returning id`)).rows[0]!.id as string;
  mine = (await asHead(newStep(eventId, groupId, 'Bước của Viên', `assignee_user_id='${VIEN}'`))).rows[0]!.id as string;
  notMine = (await asHead(newStep(eventId, groupId, 'Bước chưa giao'))).rows[0]!.id as string;
}, 60_000);

describe('who sees an event', () => {
  it('a chuyên viên of the department with no step of it does not, and cannot write under it', async () => {
    expect(await eventsSeenBy(OTHER)).toEqual([]);
    expect((await asOther(`select id from public.sce_tcsk_steps`)).rows).toEqual([]);
    await expect(asOther(`insert into public.sce_tcsk_guests (event_id, name, guest_group, organization) values ('${eventId}', 'Khách', 'DaiBieuHaNoi', 'UBND')`)).rejects.toThrow(/row-level security/);
    await expect(asOther(`insert into public.sce_tcsk_event_halls (event_id, zones) values ('${eventId}', '[]')`)).rejects.toThrow(/row-level security/);
  });

  it('a chuyên viên with a step of it does, and no other event', async () => {
    expect(await eventsSeenBy(VIEN)).toEqual(['HN có bước giao']);
    await asVien(`insert into public.sce_tcsk_guests (event_id, name, guest_group, organization) values ('${eventId}', 'Khách của Viên', 'DaiBieuHaNoi', 'UBND')`);
    await expect(asVien(`insert into public.sce_tcsk_guests (event_id, name, guest_group, organization) values ('${secondEvent}', 'Khách lạc', 'DaiBieuHaNoi', 'UBND')`)).rejects.toThrow(/row-level security/);
  });

  it('the chuyên viên who creates an event does, at once, and fills its plan', async () => {
    const own = (await asOther(`insert into public.sce_tcsk_events (name, type, event_date, department) values ('HN tự tạo', 'hoi_nghi', '2026-12-17', '${XTDT}') returning id`)).rows[0]!.id as string;
    expect(await eventsSeenBy(OTHER)).toEqual(['HN tự tạo']);
    await asOther(`insert into public.sce_tcsk_task_groups (event_id, phase, name) values ('${own}', 'phase_prepare', 'Nhóm của tôi')`);
    expect(await eventsSeenBy(VIEN)).toEqual(['HN có bước giao']);
  });

  it('a trưởng phòng keeps every event of the department', async () => {
    expect(await eventsSeenBy(HEAD)).toEqual(['HN có bước giao', 'HN không giao ai', 'HN tự tạo']);
  });

  it('the matrix accepts `assigned` and nothing unknown', async () => {
    expect((await q(`select count(*)::int as n from public.sce_tcsk_role_permissions where role = 'user' and grant_level = 'assigned'`)).rows[0]!.n).toBe(17);
    await expect(q(`update public.sce_tcsk_role_permissions set grant_level = 'mine' where permission = 'progress.read' and role = 'user'`)).rejects.toThrow(/grant_level_check/);
  });
});

describe('the accounts a step can be given (sce_tcsk_event_officers)', () => {
  const officers = (sql: (q: string) => ReturnType<typeof asHead>) => sql('select id from public.sce_tcsk_event_officers(array(select id from public.sce_tcsk_events))');
  it('lists them for a trưởng phòng, and nothing for a chuyên viên who sees the event', async () => {
    expect((await officers(asHead)).rows.map((r) => r.id)).toContain(VIEN);
    expect((await asVien('select id from public.sce_tcsk_events')).rows.length).toBeGreaterThan(0);
    expect((await officers(asVien)).rows).toEqual([]);
  });
});

describe('what a chuyên viên may do to a step (tcsk.steps_guard_assigned)', () => {
  it('ticks off their own step, and back', async () => {
    const done = await asVien(`update public.sce_tcsk_steps set completed_at = now(), completed_by = 'Viên' where id = '${mine}' returning completed_at`);
    expect(done.rows[0]!.completed_at).not.toBeNull();
    await asVien(`update public.sce_tcsk_steps set completed_at = null, completed_by = null where id = '${mine}'`);
  });

  it('cannot tick off someone else\'s step, even writing the table directly', async () => {
    await expect(asVien(`update public.sce_tcsk_steps set completed_at = now(), completed_by = 'Viên' where id = '${notMine}'`)).rejects.toThrow(/assigned to them/);
  });

  it('cannot reassign a step, to themselves included', async () => {
    await expect(asVien(`update public.sce_tcsk_steps set assignee_user_id = '${VIEN}' where id = '${notMine}'`)).rejects.toThrow(/reassigns/);
    await expect(asVien(`update public.sce_tcsk_steps set assignee_user_id = '${OTHER}' where id = '${mine}'`)).rejects.toThrow(/reassigns/);
  });

  it('adds and removes only steps nobody holds and nobody finished', async () => {
    await expect(asVien(newStep(eventId, groupId, 'Tự giao', `assignee_user_id='${VIEN}'`))).rejects.toThrow(/new step/);
    await expect(asVien(newStep(eventId, groupId, 'Đã xong', `completed_at=now()`))).rejects.toThrow(/new step/);
    await expect(asVien(`delete from public.sce_tcsk_steps where id = '${mine}'`)).rejects.toThrow(/deleted by the department/);
    const open = (await asVien(newStep(eventId, groupId, 'Bước mới'))).rows[0]!.id as string;
    await asVien(`delete from public.sce_tcsk_steps where id = '${open}'`);
  });

  it('edits the other fields of a step, while a trưởng phòng assigns and completes any of them', async () => {
    await asVien(`update public.sce_tcsk_steps set requirement = 'Yêu cầu mới' where id = '${notMine}'`);
    await asHead(`update public.sce_tcsk_steps set assignee_user_id = '${OTHER}' where id = '${notMine}'`);
    await asHead(`update public.sce_tcsk_steps set completed_at = now(), completed_by = 'TP' where id = '${notMine}'`);
    expect(await eventsSeenBy(OTHER)).toEqual(['HN có bước giao', 'HN tự tạo']);
  });
});

describe('the backfill of 202611081200 (re-applied, as the migrations are idempotent)', () => {
  it('links a free-text assignee to the one profile of that name; ambiguous and unmatched stay null; no row is stamped', async () => {
    await q(`update public.sce_tcsk_profiles set fullname = 'Lê Trùng Tên' where id in ('${OTHER}', '${HEAD}')`);
    const text = (name: string, assignee: string) => newStep(eventId, groupId, name, `assignee='${assignee}'`);
    const matched = (await q(text('Khớp', '  trần văn VIÊN '))).rows[0]!.id as string;
    const ambiguous = (await q(text('Trùng', 'Lê Trùng Tên'))).rows[0]!.id as string;
    const unmatched = (await q(text('Không ai', 'Phòng XTĐT'))).rows[0]!.id as string;
    const before = (await q(`select version, updated_at from public.sce_tcsk_steps where id = '${matched}'`)).rows[0];

    await db.exec(readFileSync(join(sqlDir, '202611081200_progress_step_assignees.sql'), 'utf8'));

    const rows = await q(`select id, assignee_user_id, version, updated_at from public.sce_tcsk_steps where id in ('${matched}', '${ambiguous}', '${unmatched}')`);
    const of = (id: string) => rows.rows.find((r) => r.id === id)!;
    expect(of(matched).assignee_user_id).toBe(VIEN);
    expect({ version: of(matched).version, updated_at: of(matched).updated_at }).toEqual(before);
    expect(of(ambiguous).assignee_user_id).toBeNull();
    expect(of(unmatched).assignee_user_id).toBeNull();
  });
});
