// CLI utility to migrate data & password hashes from SCE v2 (PostgreSQL or JSON backup)
// into the unified SCE V3 Synology NAS PostgreSQL schema.
// Usage:
//   OLD_DATABASE_URL=... DATABASE_URL=... node dist/migrate-from-v2.mjs [--copy-uploads /old/uploads /app/uploads]
//   DATABASE_URL=... node dist/migrate-from-v2.mjs --from-json /path/to/v2_backup.json

import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function stableUuid(entity: string, rawId: string): string {
  if (UUID_RE.test(rawId)) return rawId.toLowerCase();
  const hex = createHash('sha1').update(`sce-v2-migrate:${entity}:${rawId}`).digest();
  const bytes = Buffer.from(hex.subarray(0, 16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const h = bytes.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

function parseIso(raw: unknown, fallback = '2026-01-01'): string {
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.trim())) {
    return raw.trim().slice(0, 10);
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  return fallback;
}

function parseIntOrNull(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function mapRole(rawRole: unknown, rawDept: unknown): 'admin' | 'leader' | 'dept_leader' | 'user' {
  const r = String(rawRole ?? '').trim().toLowerCase();
  const d = String(rawDept ?? '').trim().toLowerCase();
  if (r === 'admin') return 'admin';
  if (r === 'leader' || (r === 'lanhdao' && d.includes('giám đốc'))) return 'leader';
  if (r === 'dept_leader' || r === 'lanhdao' || r === 'truongphong') return 'dept_leader';
  return 'user';
}

function rewriteUploadLinks(links: unknown, uploadMap: Map<string, string>): Array<{ name: string; url: string }> {
  if (!Array.isArray(links)) return [];
  const out: Array<{ name: string; url: string }> = [];
  for (const item of links) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    let url = typeof rec.url === 'string' ? rec.url.trim() : '';
    const name = typeof rec.name === 'string' ? rec.name : 'Tài liệu đính kèm';
    if (!url) continue;
    for (const [oldRel, newPath] of uploadMap.entries()) {
      if (url.endsWith(oldRel) || url.includes(`/${oldRel}`)) {
        url = newPath;
        break;
      }
    }
    if (url.startsWith('/uploads/')) {
      const base = path.basename(url);
      url = `/api/storage/files/dauthau/${encodeURIComponent(base)}`;
    }
    out.push({ name, url });
  }
  return out;
}

function copyUploadsRecursive(oldDir: string, newDir: string): Map<string, string> {
  const mapped = new Map<string, string>();
  const targetDir = path.join(newDir, 'dauthau');
  mkdirSync(targetDir, { recursive: true });
  const walk = (dir: string, relBase: string) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      const rel = relBase ? `${relBase}/${entry}` : entry;
      const st = statSync(full);
      if (st.isDirectory()) {
        walk(full, rel);
      } else if (st.isFile()) {
        const destName = entry;
        copyFileSync(full, path.join(targetDir, destName));
        mapped.set(rel, `/api/storage/files/dauthau/${encodeURIComponent(destName)}`);
      }
    }
  };
  if (existsSync(oldDir)) walk(oldDir, '');
  return mapped;
}

interface V2Bundle {
  profiles: Array<Record<string, unknown>>;
  missions: Array<Record<string, unknown>>;
  packages: Array<Record<string, unknown>>;
  steps: Array<Record<string, unknown>>;
  activity: Array<Record<string, unknown>>;
  holidays: Array<Record<string, unknown>>;
}

async function readFromPostgres(oldUrl: string): Promise<V2Bundle> {
  const oldPool = new Pool({ connectionString: oldUrl, max: 4 });
  try {
    const safeQuery = async (sql: string): Promise<Array<Record<string, unknown>>> => {
      try {
        return (await oldPool.query(sql)).rows;
      } catch {
        return [];
      }
    };
    const [profiles, missions, packages, steps, activity, holidays] = await Promise.all([
      safeQuery('select * from sce_v2_profiles'),
      safeQuery('select * from sce_v2_main_tasks'),
      safeQuery('select * from sce_v2_sub_tasks'),
      safeQuery('select * from sce_v2_steps'),
      safeQuery('select * from sce_v2_activity'),
      safeQuery('select * from sce_v2_holidays'),
    ]);
    return { profiles, missions, packages, steps, activity, holidays };
  } finally {
    await oldPool.end();
  }
}

function readFromJson(filePath: string): V2Bundle {
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as Record<string, unknown>;
  const arr = (k1: string, k2?: string) => {
    const v = raw[k1] ?? (k2 ? raw[k2] : undefined);
    return Array.isArray(v) ? (v as Array<Record<string, unknown>>) : [];
  };
  return {
    profiles: arr('profiles', 'sce_v2_profiles'),
    missions: arr('mainTasks', 'sce_v2_main_tasks'),
    packages: arr('subTasks', 'sce_v2_sub_tasks'),
    steps: arr('steps', 'sce_v2_steps'),
    activity: arr('activity', 'sce_v2_activity'),
    holidays: arr('holidays', 'sce_v2_holidays'),
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const fromJsonIdx = args.indexOf('--from-json');
  const copyIdx = args.indexOf('--copy-uploads');

  const targetUrl = process.env.DATABASE_URL;
  if (!targetUrl) throw new Error('DATABASE_URL is required for target NAS PostgreSQL.');

  const uploadMap = copyIdx !== -1 && args[copyIdx + 1]
    ? copyUploadsRecursive(path.resolve(args[copyIdx + 1]!), path.resolve(args[copyIdx + 2] || './uploads'))
    : new Map<string, string>();

  let bundle: V2Bundle;
  if (fromJsonIdx !== -1 && args[fromJsonIdx + 1]) {
    bundle = readFromJson(path.resolve(args[fromJsonIdx + 1]!));
  } else if (process.env.OLD_DATABASE_URL) {
    bundle = await readFromPostgres(process.env.OLD_DATABASE_URL);
  } else {
    throw new Error('Provide OLD_DATABASE_URL env var or --from-json <path>.');
  }

  const targetPool = new Pool({ connectionString: targetUrl, max: 6 });
  const conn = await targetPool.connect();
  try {
    await conn.query('begin');
    const userIdByOld = new Map<string, string>();
    const userIdByName = new Map<string, { id: string; department: string | null }>();

    for (const p of bundle.profiles) {
      const oldId = String(p.id ?? p.email ?? randomUUID());
      const newUid = stableUuid('user', oldId);
      const email = String(p.email ?? `${oldId}@sce.vn`).trim().toLowerCase();
      const fullname = String(p.fullname ?? p.full_name ?? email).trim();
      const department = p.department ? String(p.department).trim() : null;
      const role = mapRole(p.role, department);
      const passwordHash = String(p.password_hash ?? p.passwordHash ?? '');
      const status = String(p.status ?? 'active') === 'locked' ? 'locked' : 'active';

      const existing = await conn.query<{ id: string }>(`select id from auth.users where lower(email) = $1 limit 1`, [email]);
      const uid = existing.rows[0]?.id ?? newUid;
      userIdByOld.set(oldId, uid);
      userIdByName.set(fullname.toLowerCase(), { id: uid, department });

      if (!existing.rows[0]) {
        await conn.query(
          `insert into auth.users (id, email, password_hash, raw_user_meta_data) values ($1::uuid, $2, $3, $4::jsonb)`,
          [uid, email, passwordHash, JSON.stringify({ fullname, department })],
        );
      } else if (passwordHash) {
        await conn.query(`update auth.users set password_hash = $1 where id = $2::uuid and password_hash = ''`, [passwordHash, uid]);
      }

      await conn.query(
        `insert into public.sce_tcsk_profiles (id, email, fullname, role, department, status)
         values ($1::uuid, $2, $3, $4, $5, $6)
         on conflict (id) do update set fullname = excluded.fullname, role = excluded.role, department = excluded.department, status = excluded.status`,
        [uid, email, fullname, role, department, status],
      );
    }

    for (const h of bundle.holidays) {
      const d = parseIso(h.holiday_date ?? h.date, '');
      if (!d) continue;
      await conn.query(
        `insert into public.sce_tcsk_holidays (holiday_date, name, kind)
         values ($1::date, $2, $3)
         on conflict (holiday_date) do update set name = excluded.name, kind = excluded.kind`,
        [d, String(h.name ?? 'Ngày nghỉ lễ'), String(h.kind ?? 'holiday') === 'compensatory_workday' ? 'compensatory_workday' : 'holiday'],
      );
    }

    const missionIdMap = new Map<string, string>();
    for (const m of bundle.missions) {
      const oldId = String(m.id ?? randomUUID());
      const id = stableUuid('mission', oldId);
      missionIdMap.set(oldId, id);
      const ownerName = String(m.owner_name ?? m.ownerName ?? '').trim();
      const matched = userIdByName.get(ownerName.toLowerCase());
      const ownerUserId = m.owner_user_id ? (userIdByOld.get(String(m.owner_user_id)) ?? stableUuid('user', String(m.owner_user_id))) : (matched?.id ?? null);
      const dept = (m.department ? String(m.department) : matched?.department) ?? null;

      await conn.query(
        `insert into public.sce_tcsk_bid_missions (id, name, deadline, owner_user_id, owner_name, department, completed)
         values ($1::uuid, $2, $3::date, $4::uuid, $5, $6, $7)
         on conflict (id) do update set name = excluded.name, deadline = excluded.deadline, completed = excluded.completed`,
        [id, String(m.name ?? 'Nhiệm vụ V2'), parseIso(m.deadline, '2026-12-31'), ownerUserId, ownerName, dept, Boolean(m.completed)],
      );
    }

    const packageIdMap = new Map<string, string>();
    for (const pkg of bundle.packages) {
      const oldId = String(pkg.id ?? randomUUID());
      const id = stableUuid('package', oldId);
      packageIdMap.set(oldId, id);
      const oldMissionId = String(pkg.main_task_id ?? pkg.mission_id ?? pkg.missionId ?? '');
      const missionId = missionIdMap.get(oldMissionId);
      if (!missionId) continue;

      const ownerName = String(pkg.owner_name ?? pkg.ownerName ?? '').trim();
      const matched = userIdByName.get(ownerName.toLowerCase());
      const ownerUserId = pkg.owner_user_id ? (userIdByOld.get(String(pkg.owner_user_id)) ?? stableUuid('user', String(pkg.owner_user_id))) : (matched?.id ?? null);
      const dept = (pkg.department ? String(pkg.department) : matched?.department) ?? null;

      await conn.query(
        `insert into public.sce_tcsk_bid_packages (
           id, mission_id, name, process_title, bidding_method, contract_type, start_date,
           owner_user_id, owner_name, department, budget, winning_bid, contractor, contract_date,
           note, completed, archived, archived_at
         ) values (
           $1::uuid, $2::uuid, $3, $4, $5, $6, $7::date,
           $8::uuid, $9, $10, $11::bigint, $12::bigint, $13, $14::date,
           $15, $16, $17, $18::timestamptz
         ) on conflict (id) do update set
           name = excluded.name, bidding_method = excluded.bidding_method, contract_type = excluded.contract_type,
           completed = excluded.completed, archived = excluded.archived`,
        [
          id,
          missionId,
          String(pkg.name ?? 'Gói thầu V2'),
          String(pkg.process_title ?? pkg.processTitle ?? 'Quy trình Chỉ định thầu'),
          String(pkg.bidding_method ?? pkg.biddingMethod ?? ''),
          String(pkg.contract_type ?? pkg.contractType ?? 'Trọn gói'),
          parseIso(pkg.start_date ?? pkg.startDate, '2026-01-01'),
          ownerUserId,
          ownerName,
          dept,
          parseIntOrNull(pkg.budget),
          parseIntOrNull(pkg.winning_bid ?? pkg.winningBid),
          String(pkg.contractor ?? ''),
          pkg.contract_date || pkg.contractDate ? parseIso(pkg.contract_date ?? pkg.contractDate) : null,
          String(pkg.note ?? ''),
          Boolean(pkg.completed),
          Boolean(pkg.archived),
          pkg.archived_at ? String(pkg.archived_at) : null,
        ],
      );
    }

    for (let i = 0; i < bundle.steps.length; i += 1) {
      const s = bundle.steps[i]!;
      const oldPkgId = String(s.sub_task_id ?? s.package_id ?? s.packageId ?? '');
      const packageId = packageIdMap.get(oldPkgId);
      if (!packageId) continue;
      const oldStepId = String(s.id ?? `${oldPkgId}:${i}`);
      const id = stableUuid('step', oldStepId);
      const links = rewriteUploadLinks(s.links, uploadMap);
      const subTasks = Array.isArray(s.sub_tasks ?? s.subTasks) ? (s.sub_tasks ?? s.subTasks) : [];
      const templateForm = s.template_form ?? s.templateForm ?? null;

      await conn.query(
        `insert into public.sce_tcsk_bid_steps (
           id, package_id, sort, name, deadline, days, day_type, completed,
           completed_by_name, completed_at, links, sub_tasks, template_form, template_step_uid, is_custom
         ) values (
           $1::uuid, $2::uuid, $3::integer, $4, $5::date, $6::integer, $7, $8,
           $9, $10::timestamptz, $11::jsonb, $12::jsonb, $13::jsonb, $14, $15
         ) on conflict (id) do update set completed = excluded.completed, links = excluded.links`,
        [
          id,
          packageId,
          Number(s.sort ?? (i + 1) * 10),
          String(s.name ?? `Bước ${i + 1}`),
          parseIso(s.deadline, '2026-01-01'),
          Number(s.days ?? 0),
          String(s.day_type ?? s.dayType ?? 'workday') === 'calendar' ? 'calendar' : 'workday',
          Boolean(s.completed),
          String(s.completed_by_name ?? s.completedByName ?? ''),
          s.completed_at || s.completedAt ? String(s.completed_at ?? s.completedAt) : null,
          JSON.stringify(links),
          JSON.stringify(subTasks),
          templateForm ? JSON.stringify(templateForm) : null,
          s.template_step_uid ?? s.templateStepUid ?? null,
          Boolean(s.is_custom ?? s.isCustom),
        ],
      );
    }

    for (let i = 0; i < bundle.activity.length; i += 1) {
      const a = bundle.activity[i]!;
      const oldPkgId = String(a.sub_task_id ?? a.package_id ?? a.packageId ?? '');
      const packageId = packageIdMap.get(oldPkgId);
      if (!packageId) continue;
      const id = stableUuid('activity', String(a.id ?? `${oldPkgId}:${i}`));
      await conn.query(
        `insert into public.sce_tcsk_bid_activity (id, package_id, at, by_name, text)
         values ($1::uuid, $2::uuid, $3::timestamptz, $4, $5)
         on conflict (id) do nothing`,
        [id, packageId, String(a.at ?? new Date().toISOString()), String(a.by_name ?? a.byName ?? 'Hệ thống'), String(a.text ?? '')],
      );
    }

    await conn.query('commit');
    console.log(
      `[migrate-v2] Imported ${bundle.profiles.length} profiles, ${bundle.missions.length} missions, ${bundle.packages.length} packages, ${bundle.steps.length} steps, ${uploadMap.size} files.`,
    );
  } catch (err) {
    await conn.query('rollback').catch(() => {});
    throw err;
  } finally {
    conn.release();
    await targetPool.end();
  }
}

main().catch((err) => {
  console.error('[migrate-v2] Migration failed:', err);
  process.exit(1);
});
