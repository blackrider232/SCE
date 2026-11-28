// CLI utility to migrate data & password hashes from SCE v2 (PostgreSQL or JSON backup)
// into the unified SCE V3 Synology NAS PostgreSQL schema.
// Usage:
//   OLD_DATABASE_URL=... DATABASE_URL=... node dist/migrate-from-v2.mjs [--copy-uploads /old/uploads /app/uploads]
//   DATABASE_URL=... node dist/migrate-from-v2.mjs --from-json /path/to/v2_backup.json

import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SPECIALIST_DEPARTMENTS = [
  'Phòng Hành chính - Tổ chức',
  'Phòng Phát triển doanh nghiệp',
  'Phòng Xúc tiến đầu tư',
  'Phòng Tư vấn doanh nghiệp',
] as const;

const BOARD_DEPARTMENT = 'Ban Giám đốc';

function safeDecodeUriComponent(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function stableUuid(entity: string, rawId: string): string {
  if (UUID_RE.test(rawId)) return rawId.toLowerCase();
  const hex = createHash('sha1').update(`sce-v2-migrate:${entity}:${rawId}`).digest();
  const bytes = Buffer.from(hex.subarray(0, 16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const h = bytes.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

export function parseIso(raw: unknown, fallback = '2026-01-01'): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
    const vnMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(trimmed);
    if (vnMatch) {
      const day = vnMatch[1]!.padStart(2, '0');
      const month = vnMatch[2]!.padStart(2, '0');
      return `${vnMatch[3]!}-${month}-${day}`;
    }
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const year = String(raw.getUTCFullYear());
    const month = String(raw.getUTCMonth() + 1).padStart(2, '0');
    const day = String(raw.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return fallback;
}

export function parseTimestamptz(raw: unknown, fallback: string | null = null): string | null {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString();
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    const vnMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(trimmed);
    if (vnMatch) {
      const day = vnMatch[1]!.padStart(2, '0');
      const month = vnMatch[2]!.padStart(2, '0');
      const hour = (vnMatch[4] ?? '00').padStart(2, '0');
      const min = (vnMatch[5] ?? '00').padStart(2, '0');
      const sec = (vnMatch[6] ?? '00').padStart(2, '0');
      return `${vnMatch[3]!}-${month}-${day}T${hour}:${min}:${sec}+07:00`;
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return fallback;
}

export function parseMoneyOrNull(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const stripped = trimmed.replace(/[.,\s]/g, '');
    if (/^-?\d+$/.test(stripped)) {
      const n = Number(stripped);
      return Number.isFinite(n) ? Math.max(0, Math.round(n)) : null;
    }
    const direct = Number(trimmed);
    return Number.isFinite(direct) ? Math.max(0, Math.round(direct)) : null;
  }
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : null;
}

function mapRole(rawRole: unknown, rawDept: unknown): 'admin' | 'leader' | 'dept_leader' | 'user' {
  const r = String(rawRole ?? '').trim().toLowerCase();
  const d = String(rawDept ?? '').trim().toLowerCase();
  if (r === 'admin') return 'admin';
  if (r === 'leader' || (r === 'lanhdao' && d.includes('giám đốc'))) return 'leader';
  if (r === 'dept_leader' || r === 'lanhdao' || r === 'truongphong') return 'dept_leader';
  return 'user';
}

export function normalizeDepartment(rawDept: unknown): string | null {
  if (typeof rawDept !== 'string') return null;
  const trimmed = rawDept.trim();
  if (!trimmed) return null;
  const exact = [...SPECIALIST_DEPARTMENTS, BOARD_DEPARTMENT].find(
    (dept) => dept.toLowerCase() === trimmed.toLowerCase(),
  );
  if (exact) return exact;
  const folded = trimmed.toLowerCase();
  if (folded.includes('hành chính') || folded.includes('hctc') || folded.includes('tổ chức')) {
    return 'Phòng Hành chính - Tổ chức';
  }
  if (folded.includes('phát triển') || folded.includes('ptdn')) {
    return 'Phòng Phát triển doanh nghiệp';
  }
  if (folded.includes('xúc tiến') || folded.includes('xtdt')) {
    return 'Phòng Xúc tiến đầu tư';
  }
  if (folded.includes('tư vấn') || folded.includes('tvdn')) {
    return 'Phòng Tư vấn doanh nghiệp';
  }
  if (folded.includes('giám đốc') || folded.includes('bgd')) {
    return BOARD_DEPARTMENT;
  }
  return null;
}

export function resolveProfileDepartment(
  role: 'admin' | 'leader' | 'dept_leader' | 'user',
  rawDept: unknown,
  status: 'pending' | 'active' | 'locked',
): string | null {
  if (role === 'admin') return null;
  if (role === 'leader') return BOARD_DEPARTMENT;
  const normalized = normalizeDepartment(rawDept);
  if (normalized && (SPECIALIST_DEPARTMENTS as readonly string[]).includes(normalized)) {
    return normalized;
  }
  return status === 'active' ? 'Phòng Xúc tiến đầu tư' : null;
}

export function rewriteAttachmentUrl(rawUrl: string, uploadMap: Map<string, string> = new Map()): string {
  const url = rawUrl.trim();
  if (!url) return '';
  if (url.startsWith('./bieu_mau_goc/') || url.startsWith('/bieu_mau_goc/')) {
    return url;
  }
  for (const [oldRel, newPath] of uploadMap.entries()) {
    if (url.endsWith(oldRel) || url.includes(`/${oldRel}`)) {
      return newPath;
    }
  }
  if (url.startsWith('/api/storage/files/dauthau/') || url.startsWith('/api/storage/files/sukien/')) {
    return url;
  }
  const fullStorageMatch = /^https?:\/\/[^/]+\/api\/storage\/files\/(?:(dauthau|sukien)\/)?([^/?#]+)/i.exec(url);
  if (fullStorageMatch) {
    const folder = fullStorageMatch[1] ?? 'dauthau';
    const fileName = safeDecodeUriComponent(fullStorageMatch[2]!);
    return `/api/storage/files/${folder}/${encodeURIComponent(fileName)}`;
  }
  if (url.startsWith('/api/storage/files/')) {
    const rawName = url.slice('/api/storage/files/'.length).split(/[?#]/)[0] ?? '';
    const fileName = safeDecodeUriComponent(rawName);
    return fileName ? `/api/storage/files/dauthau/${encodeURIComponent(fileName)}` : url;
  }
  if (url.startsWith('/uploads/')) {
    const rawName = path.posix.basename(url.split(/[?#]/)[0] ?? url);
    const fileName = safeDecodeUriComponent(rawName);
    return `/api/storage/files/dauthau/${encodeURIComponent(fileName)}`;
  }
  return url;
}

function rewriteTemplateForm(tf: unknown, uploadMap: Map<string, string>): unknown {
  if (!tf || typeof tf !== 'object' || Array.isArray(tf)) return tf ?? null;
  const rec = tf as Record<string, unknown>;
  if (typeof rec.url !== 'string') return rec;
  return {
    ...rec,
    url: rewriteAttachmentUrl(rec.url, uploadMap),
  };
}

function rewriteUploadLinks(links: unknown, uploadMap: Map<string, string>): Array<{ name: string; url: string }> {
  if (!Array.isArray(links)) return [];
  const out: Array<{ name: string; url: string }> = [];
  for (const item of links) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawUrl = typeof rec.url === 'string' ? rec.url.trim() : '';
    const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : 'Tài liệu đính kèm';
    if (!rawUrl) continue;
    out.push({ name, url: rewriteAttachmentUrl(rawUrl, uploadMap) });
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

export interface V2Bundle {
  profiles: Array<Record<string, unknown>>;
  missions: Array<Record<string, unknown>>;
  packages: Array<Record<string, unknown>>;
  steps: Array<Record<string, unknown>>;
  activity: Array<Record<string, unknown>>;
  holidays: Array<Record<string, unknown>>;
}

export interface SqlExecutor {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
}

export function flattenAppData(
  appData: Record<string, unknown>,
  profiles: Array<Record<string, unknown>> = [],
): V2Bundle {
  const rawMissions = Array.isArray(appData.missions)
    ? (appData.missions as Array<Record<string, unknown>>)
    : Array.isArray(appData.mainTasks)
      ? (appData.mainTasks as Array<Record<string, unknown>>)
      : [];

  const missions: Array<Record<string, unknown>> = [];
  const packages: Array<Record<string, unknown>> = [];
  const steps: Array<Record<string, unknown>> = [];
  const activity: Array<Record<string, unknown>> = [];
  const holidays = Array.isArray(appData.holidays) ? (appData.holidays as Array<Record<string, unknown>>) : [];

  rawMissions.forEach((m, mIdx) => {
    const oldMissionId = String(m.id ?? `mission-${mIdx}`);
    const mOwnerName = m.owner_name ?? m.ownerName ?? m.owner ?? '';
    missions.push({
      ...m,
      id: oldMissionId,
      owner_name: mOwnerName,
    });

    const rawPackages = Array.isArray(m.packages) ? (m.packages as Array<Record<string, unknown>>) : [];
    rawPackages.forEach((pkg, pIdx) => {
      const oldPkgId = String(pkg.id ?? `pkg-${mIdx}-${pIdx}`);
      const pkgOwnerName = pkg.owner_name ?? pkg.ownerName ?? pkg.owner ?? '';
      packages.push({
        ...pkg,
        id: oldPkgId,
        mission_id: oldMissionId,
        owner_name: pkgOwnerName,
      });

      const rawSteps = Array.isArray(pkg.steps) ? (pkg.steps as Array<Record<string, unknown>>) : [];
      rawSteps.forEach((s, sIdx) => {
        const oldStepId = String(s.id ?? `${oldPkgId}:${sIdx}`);
        steps.push({
          ...s,
          id: oldStepId,
          package_id: oldPkgId,
          sort: s.sort ?? (sIdx + 1) * 10,
          days: s.days ?? s.originalDays ?? 0,
          day_type: s.day_type ?? s.dayType ?? s.originalDayType ?? 'workday',
          completed_by_name: s.completed_by_name ?? s.completedByName ?? s.completedBy ?? '',
          completed_at: s.completed_at ?? s.completedAt ?? null,
          sub_tasks: s.sub_tasks ?? s.subTasks ?? [],
          template_form: s.template_form ?? s.templateForm ?? null,
          template_step_uid: s.template_step_uid ?? s.templateStepUid ?? null,
          is_custom: s.is_custom ?? s.isCustom ?? false,
        });
      });

      const rawActivityLog = Array.isArray(pkg.activityLog) ? pkg.activityLog : null;
      const rawLogs = Array.isArray(pkg.logs) ? pkg.logs : null;
      const entries = rawActivityLog ?? rawLogs ?? [];
      entries.forEach((entry, lIdx) => {
        if (typeof entry === 'string') {
          const text = entry.trim();
          if (!text) return;
          activity.push({
            id: `${oldPkgId}:log:${lIdx}`,
            package_id: oldPkgId,
            at: pkg.startDate ?? pkg.start_date ?? '2026-01-01T00:00:00.000Z',
            by_name: String(pkgOwnerName || 'Hệ thống'),
            text,
          });
          return;
        }
        if (entry && typeof entry === 'object') {
          const rec = entry as Record<string, unknown>;
          const text = String(rec.text ?? rec.message ?? '').trim();
          if (!text) return;
          activity.push({
            ...rec,
            id: rec.id ?? `${oldPkgId}:log:${lIdx}`,
            package_id: oldPkgId,
            at: rec.at ?? rec.time ?? new Date().toISOString(),
            by_name: String(rec.by_name ?? rec.byName ?? rec.by ?? (pkgOwnerName || 'Hệ thống')),
            text,
          });
        }
      });
    });
  });

  return { profiles, missions, packages, steps, activity, holidays };
}

export function extractV2Bundle(raw: Record<string, unknown>): V2Bundle {
  const arr = (k1: string, k2?: string) => {
    const v = raw[k1] ?? (k2 ? raw[k2] : undefined);
    return Array.isArray(v) ? (v as Array<Record<string, unknown>>) : [];
  };

  const profilesFromTop = arr('profiles', 'sce_v2_profiles');
  const appDataObj =
    raw.appData && typeof raw.appData === 'object' && !Array.isArray(raw.appData)
      ? (raw.appData as Record<string, unknown>)
      : null;

  if (appDataObj && (Array.isArray(appDataObj.missions) || Array.isArray(appDataObj.mainTasks))) {
    const nestedProfiles =
      profilesFromTop.length > 0
        ? profilesFromTop
        : Array.isArray(appDataObj.profiles)
          ? (appDataObj.profiles as Array<Record<string, unknown>>)
          : [];
    return flattenAppData(appDataObj, nestedProfiles);
  }

  if (Array.isArray(raw.missions)) {
    return flattenAppData(raw, profilesFromTop);
  }

  return {
    profiles: profilesFromTop,
    missions: arr('mainTasks', 'sce_v2_main_tasks'),
    packages: arr('subTasks', 'sce_v2_sub_tasks'),
    steps: arr('steps', 'sce_v2_steps'),
    activity: arr('activity', 'sce_v2_activity'),
    holidays: arr('holidays', 'sce_v2_holidays'),
  };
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
    const [profiles, appDataRows] = await Promise.all([
      safeQuery('select * from sce_v2_profiles'),
      safeQuery('select data from sce_v2_app_data where id = 1 limit 1'),
    ]);

    const appData = appDataRows[0]?.data;
    if (
      appData &&
      typeof appData === 'object' &&
      !Array.isArray(appData) &&
      (Array.isArray((appData as Record<string, unknown>).missions) ||
        Array.isArray((appData as Record<string, unknown>).mainTasks))
    ) {
      return flattenAppData(appData as Record<string, unknown>, profiles);
    }

    const [missions, packages, steps, activity, holidays] = await Promise.all([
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
  return extractV2Bundle(raw);
}

export async function importV2Bundle(
  conn: SqlExecutor,
  bundle: V2Bundle,
  uploadMap: Map<string, string> = new Map(),
): Promise<{ profiles: number; missions: number; packages: number; steps: number; activity: number; files: number }> {
  await conn.query('begin');
  try {
    const userIdByOld = new Map<string, string>();
    const userIdByName = new Map<string, { id: string; department: string | null }>();

    for (const p of bundle.profiles) {
      const oldId = String(p.id ?? p.email ?? randomUUID());
      const newUid = stableUuid('user', oldId);
      const email = String(p.email ?? `${oldId}@sce.vn`).trim().toLowerCase();
      const fullname = String(p.fullname ?? p.full_name ?? email).trim() || email;
      const rawDepartment = normalizeDepartment(p.department);
      const role = mapRole(p.role, rawDepartment);
      const passwordHash = String(p.password_hash ?? p.passwordHash ?? '');
      const status: 'active' | 'locked' =
        typeof p.is_active === 'boolean'
          ? (p.is_active ? 'active' : 'locked')
          : (String(p.status ?? 'active') === 'locked' ? 'locked' : 'active');
      const profileDepartment = resolveProfileDepartment(role, rawDepartment, status);

      const existing = await conn.query<{ id: string }>(`select id from auth.users where lower(email) = $1 limit 1`, [email]);
      const uid = existing.rows[0]?.id ?? newUid;
      userIdByOld.set(oldId, uid);
      userIdByName.set(fullname.toLowerCase(), { id: uid, department: rawDepartment ?? profileDepartment });

      if (!existing.rows[0]) {
        await conn.query(
          `insert into auth.users (id, email, password_hash, raw_user_meta_data) values ($1::uuid, $2, $3, $4::jsonb)`,
          [uid, email, passwordHash, JSON.stringify({ fullname, department: profileDepartment })],
        );
      } else if (passwordHash) {
        await conn.query(`update auth.users set password_hash = $1 where id = $2::uuid and password_hash = ''`, [passwordHash, uid]);
      }

      await conn.query(
        `insert into public.sce_tcsk_profiles (id, email, fullname, role, department, status)
         values ($1::uuid, $2, $3, $4, $5, $6)
         on conflict (id) do update set fullname = excluded.fullname, role = excluded.role, department = excluded.department, status = excluded.status`,
        [uid, email, fullname, role, profileDepartment, status],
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
      const ownerName = String(m.owner_name ?? m.ownerName ?? m.owner ?? '').trim();
      const matched = userIdByName.get(ownerName.toLowerCase());
      const ownerUserId = m.owner_user_id ? (userIdByOld.get(String(m.owner_user_id)) ?? stableUuid('user', String(m.owner_user_id))) : (matched?.id ?? null);
      const dept = normalizeDepartment(m.department) ?? matched?.department ?? null;
      const missionName = String(m.name ?? '').trim() || 'Nhiệm vụ V2';

      await conn.query(
        `insert into public.sce_tcsk_bid_missions (id, name, deadline, owner_user_id, owner_name, department, completed)
         values ($1::uuid, $2, $3::date, $4::uuid, $5, $6, $7)
         on conflict (id) do update set name = excluded.name, deadline = excluded.deadline, completed = excluded.completed`,
        [id, missionName, parseIso(m.deadline, '2026-12-31'), ownerUserId, ownerName, dept, Boolean(m.completed)],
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

      const ownerName = String(pkg.owner_name ?? pkg.ownerName ?? pkg.owner ?? '').trim();
      const matched = userIdByName.get(ownerName.toLowerCase());
      const ownerUserId = pkg.owner_user_id ? (userIdByOld.get(String(pkg.owner_user_id)) ?? stableUuid('user', String(pkg.owner_user_id))) : (matched?.id ?? null);
      const dept = normalizeDepartment(pkg.department) ?? matched?.department ?? null;
      const pkgName = String(pkg.name ?? '').trim() || 'Gói thầu V2';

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
          pkgName,
          String(pkg.process_title ?? pkg.processTitle ?? 'Quy trình Chỉ định thầu'),
          String(pkg.bidding_method ?? pkg.biddingMethod ?? ''),
          String(pkg.contract_type ?? pkg.contractType ?? 'Trọn gói'),
          parseIso(pkg.start_date ?? pkg.startDate, '2026-01-01'),
          ownerUserId,
          ownerName,
          dept,
          parseMoneyOrNull(pkg.budget),
          parseMoneyOrNull(pkg.winning_bid ?? pkg.winningBid),
          String(pkg.contractor ?? ''),
          pkg.contract_date || pkg.contractDate ? parseIso(pkg.contract_date ?? pkg.contractDate, '') || null : null,
          String(pkg.note ?? ''),
          Boolean(pkg.completed),
          Boolean(pkg.archived),
          parseTimestamptz(pkg.archived_at ?? pkg.archivedAt, null),
        ],
      );
    }

    let importedSteps = 0;
    await conn.query("set local session_replication_role = 'replica'");
    try {
      for (let i = 0; i < bundle.steps.length; i += 1) {
        const s = bundle.steps[i]!;
        const oldPkgId = String(s.sub_task_id ?? s.package_id ?? s.packageId ?? '');
        const packageId = packageIdMap.get(oldPkgId);
        if (!packageId) continue;
        const oldStepId = String(s.id ?? `${oldPkgId}:${i}`);
        const id = stableUuid('step', oldStepId);
        const links = rewriteUploadLinks(s.links, uploadMap);
        const subTasks = Array.isArray(s.sub_tasks ?? s.subTasks) ? (s.sub_tasks ?? s.subTasks) : [];
        const templateForm = rewriteTemplateForm(s.template_form ?? s.templateForm ?? null, uploadMap);
        const stepName = String(s.name ?? '').trim() || `Bước ${i + 1}`;
        const days = Math.max(0, Math.round(Number(s.days ?? s.originalDays ?? 0) || 0));

        await conn.query(
          `insert into public.sce_tcsk_bid_steps (
             id, package_id, sort, name, deadline, days, day_type, completed,
             completed_by_name, completed_at, links, sub_tasks, template_form, template_step_uid, is_custom
           ) values (
             $1::uuid, $2::uuid, $3::integer, $4, $5::date, $6::integer, $7, $8,
             $9, $10::timestamptz, $11::jsonb, $12::jsonb, $13::jsonb, $14, $15
           ) on conflict (id) do nothing`,
          [
            id,
            packageId,
            Number(s.sort ?? (i + 1) * 10),
            stepName,
            parseIso(s.deadline, '2026-01-01'),
            days,
            String(s.day_type ?? s.dayType ?? s.originalDayType ?? 'workday') === 'calendar' ? 'calendar' : 'workday',
            Boolean(s.completed),
            String(s.completed_by_name ?? s.completedByName ?? s.completedBy ?? ''),
            parseTimestamptz(s.completed_at ?? s.completedAt, null),
            JSON.stringify(links),
            JSON.stringify(subTasks),
            templateForm ? JSON.stringify(templateForm) : null,
            s.template_step_uid ?? s.templateStepUid ?? null,
            Boolean(s.is_custom ?? s.isCustom),
          ],
        );
        importedSteps += 1;
      }
    } finally {
      await conn.query("set local session_replication_role = 'origin'").catch(() => {});
    }

    let importedActivity = 0;
    const fallbackAt = new Date().toISOString();
    for (let i = 0; i < bundle.activity.length; i += 1) {
      const a = bundle.activity[i]!;
      const oldPkgId = String(a.sub_task_id ?? a.package_id ?? a.packageId ?? '');
      const packageId = packageIdMap.get(oldPkgId);
      if (!packageId) continue;
      const text = String(a.text ?? '').trim();
      if (!text) continue;
      const id = stableUuid('activity', String(a.id ?? `${oldPkgId}:${i}`));
      const at = parseTimestamptz(a.at, fallbackAt) ?? fallbackAt;
      await conn.query(
        `insert into public.sce_tcsk_bid_activity (id, package_id, at, by_name, text)
         values ($1::uuid, $2::uuid, $3::timestamptz, $4, $5)
         on conflict (id) do nothing`,
        [id, packageId, at, String(a.by_name ?? a.byName ?? 'Hệ thống'), text],
      );
      importedActivity += 1;
    }

    await conn.query('commit');
    return {
      profiles: bundle.profiles.length,
      missions: bundle.missions.length,
      packages: packageIdMap.size,
      steps: importedSteps,
      activity: importedActivity,
      files: uploadMap.size,
    };
  } catch (err) {
    await conn.query('rollback').catch(() => {});
    throw err;
  }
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
    const summary = await importV2Bundle(conn, bundle, uploadMap);
    console.log(
      `[migrate-v2] Imported ${summary.profiles} profiles, ${summary.missions} missions, ${summary.packages} packages, ${summary.steps} steps, ${summary.files} files.`,
    );
  } finally {
    conn.release();
    await targetPool.end();
  }
}

const cliEntry = typeof process !== 'undefined' && Array.isArray(process.argv) ? process.argv[1] : undefined;
const isDirectCli =
  typeof cliEntry === 'string' &&
  cliEntry.length > 0 &&
  (path.resolve(cliEntry) === path.resolve(fileURLToPath(import.meta.url)) ||
    path.basename(cliEntry).startsWith('migrate-from-v2.'));

if (isDirectCli) {
  main().catch((err) => {
    console.error('[migrate-v2] Migration failed:', err);
    process.exit(1);
  });
}
