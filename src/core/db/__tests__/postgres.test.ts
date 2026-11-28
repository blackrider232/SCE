import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import type { Email, IsoDate, UserId, Version } from '@/core/brand';
import { buildWorkCalendar, nowInstant } from '@/core/dates';
import { supabaseDb } from '@/core/db';
import { supabaseAuditWriter } from '@/core/db/supabase';
import { postgresPgClient } from '@/core/db/postgres';
import { runCommand, commandLookup } from '@/core/commands/pipeline';
import { DEFAULT_SETTINGS } from '@/core/settings';
import { featureServers } from '@/features/registry-server';
import { XTDT } from '@/core/testing/actors';
import { newId } from '@/core/brand';

async function setupPg() {
  const pglite = new PGlite();
  const bootstrapSql = readFileSync(join(process.cwd(), 'nas-backend', 'sql', '0000_nas_auth_bootstrap.sql'), 'utf8');
  await pglite.exec(bootstrapSql);

  const migDir = join(process.cwd(), 'supabase', 'migrations');
  const files = readdirSync(migDir).filter((f) => /^\d{4,14}_.*\.sql$/.test(f)).sort();
  for (const f of files) {
    await pglite.exec(readFileSync(join(migDir, f), 'utf8'));
  }

  // Turn MFA enforcement off as NAS runtime does by default, and seed two users
  await pglite.exec(`update tcsk.flags set value = 'off' where key = 'mfa_enforced'`);

  const adminId = '00000000-0000-4000-8000-000000000001' as UserId;
  const userId = '00000000-0000-4000-8000-000000000002' as UserId;
  await pglite.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${adminId}', 'admin@sce.vn', '{"fullname":"Admin SCE"}'),
      ('${userId}', 'chuyenvien@sce.vn', '{"fullname":"Chuyên viên A","department":"${XTDT}"}');
    update public.sce_tcsk_profiles set status = 'active' where id = '${userId}';
  `);

  const lookup = commandLookup(featureServers);
  const serviceClient = postgresPgClient(pglite, { role: 'service_role' });
  const auditWriter = supabaseAuditWriter(() => serviceClient);

  const actorFor = async (id: UserId) => {
    const client = postgresPgClient(pglite, { role: 'authenticated', userId: id, aal: 'aal2' });
    const profRes = await client.from('sce_tcsk_profiles').select('*').eq('id', id).maybeSingle();
    const row = profRes.data as { id: UserId; email: Email; fullname: string; role: 'admin' | 'user'; department: typeof XTDT | null; status: 'active'; created_at: string; updated_at: string };
    const actor = {
      profile: {
        id: row.id,
        email: row.email,
        fullname: row.fullname,
        role: row.role,
        department: row.department,
        status: row.status,
        createdAt: row.created_at as never,
        updatedAt: row.updated_at as never,
      },
      aal: 'aal2' as const,
      hasVerifiedTotp: false,
    };
    return {
      actor,
      db: supabaseDb(client, actor),
      settings: { ...DEFAULT_SETTINGS, version: 1 as Version },
      calendar: buildWorkCalendar([]),
      now: nowInstant(),
    };
  };

  return { pglite, lookup, auditWriter, actorFor, adminId, userId };
}

describe('postgresPgClient over PGlite with full schema + RLS', () => {
  it('bootstraps first admin, runs RLS-enforced bidding + PDF trigger + backup round-trip + command audit', async () => {
    const { pglite, lookup, auditWriter, actorFor, adminId, userId } = await setupPg();
    const adminCtx = await actorFor(adminId);
    const userCtx = await actorFor(userId);
    expect(adminCtx.actor.profile.role).toBe('admin');
    expect(userCtx.actor.profile.role).toBe('user');

    // Read seeded 4 processes + 9 legal docs through supabaseDb(postgresPgClient)
    const biddingRead = await runCommand(userCtx, lookup, 'bidding.missions.create', {
      id: newId<'BidMission'>(),
      draft: { name: 'Nhiệm vụ từ PostgreSQL', deadline: '2026-12-31' as IsoDate },
    }, auditWriter);
    if (!biddingRead.ok) throw new Error(`mission fail: ${biddingRead.kind} ${biddingRead.message} ${JSON.stringify(biddingRead.fieldErrors ?? {})}`);
    expect(biddingRead.ok).toBe(true);
    const createdMission = biddingRead.value as { id: string };

    // Fetch chi_dinh_thau process via raw query
    const procs = (await pglite.query(`select id from public.sce_tcsk_bid_processes where key = 'chi_dinh_thau'`)).rows as Array<{ id: string }>;
    const procId = procs[0]!.id as never;

    const pkgRes = await runCommand(userCtx, lookup, 'bidding.packages.create', {
      id: newId<'BidPackage'>(),
      missionId: createdMission.id as never,
      draft: { name: 'Gói test PostgreSQL', processId: procId, startDate: '2026-11-06' as IsoDate, ownerUserId: null },
    }, auditWriter);
    if (!pkgRes.ok) throw new Error(`pkg fail: ${pkgRes.kind} ${pkgRes.message} ${JSON.stringify(pkgRes.fieldErrors ?? {})}`);
    expect(pkgRes.ok).toBe(true);
    const createdPkg = pkgRes.value as { id: string };

    const step0 = (await pglite.query(`select id, version from public.sce_tcsk_bid_steps where package_id = $1 order by sort asc limit 1`, [createdPkg.id])).rows[0] as { id: string; version: number };

    // Trigger check: direct SQL update setting completed=true without PDF fails with step_pdf_required!
    const directClient = postgresPgClient(pglite, { role: 'authenticated', userId, aal: 'aal2' });
    const rawUpd = await directClient
      .from('sce_tcsk_bid_steps')
      .update({ completed: true })
      .eq('id', step0.id);
    expect(rawUpd.error?.message).toContain('step_pdf_required');

    // Atomic completion via command with PDF succeeds!
    const completeRes = await runCommand(userCtx, lookup, 'bidding.steps.setCompleted', {
      id: step0.id as never,
      version: step0.version as Version,
      completed: true,
      pdfLink: { name: 'Quyet_dinh.pdf', url: '/api/storage/files/dauthau/qd.pdf' as never },
    }, auditWriter);
    expect(completeRes.ok).toBe(true);

    // Backup export + audit tail via RPCs
    const bk = await adminCtx.db.rpc('sce_tcsk_create_backup', { note: 'PG test backup', kind: 'manual' });
    expect(bk.id).toBeGreaterThan(0);
    const auditPage = await adminCtx.db.rpc('sce_tcsk_list_audit', { limit: 10 });
    expect(auditPage.length).toBeGreaterThanOrEqual(3);
  }, 30000);
});
