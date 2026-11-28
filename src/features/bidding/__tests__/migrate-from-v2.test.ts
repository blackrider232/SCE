import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import {
  extractV2Bundle,
  importV2Bundle,
  normalizeDepartment,
  parseIso,
  parseMoneyOrNull,
  parseTimestamptz,
  resolveProfileDepartment,
  rewriteAttachmentUrl,
} from '../../../../nas-backend/src/migrate-from-v2';

describe('migrate-from-v2', () => {
  it('parses ISO, timestamps, UTC Dates, and DD/MM/YYYY dates cleanly', () => {
    expect(parseIso('2026-05-20')).toBe('2026-05-20');
    expect(parseIso('2026-05-20T09:30:00.000Z')).toBe('2026-05-20');
    expect(parseIso('20/05/2026')).toBe('2026-05-20');
    expect(parseIso('5/2/2026')).toBe('2026-02-05');
    expect(parseIso(new Date(Date.UTC(2026, 4, 20)))).toBe('2026-05-20');
    expect(parseIso('invalid', '2026-12-31')).toBe('2026-12-31');

    expect(parseTimestamptz('20/05/2026')).toBe('2026-05-20T00:00:00+07:00');
    expect(parseTimestamptz('20/05/2026 14:30')).toBe('2026-05-20T14:30:00+07:00');
    expect(parseTimestamptz('2026-05-20T09:30:00.000Z')).toBe('2026-05-20T09:30:00.000Z');
    expect(parseTimestamptz('', null)).toBeNull();
  });

  it('normalizes departments and satisfies active scope rules per role', () => {
    expect(normalizeDepartment('Phòng Xúc tiến đầu tư')).toBe('Phòng Xúc tiến đầu tư');
    expect(normalizeDepartment('HCTC')).toBe('Phòng Hành chính - Tổ chức');
    expect(resolveProfileDepartment('admin', 'Phòng Xúc tiến đầu tư', 'active')).toBeNull();
    expect(resolveProfileDepartment('leader', '', 'active')).toBe('Ban Giám đốc');
    expect(resolveProfileDepartment('dept_leader', 'Phòng Xúc tiến đầu tư', 'active')).toBe('Phòng Xúc tiến đầu tư');
    expect(resolveProfileDepartment('user', '', 'active')).toBe('Phòng Xúc tiến đầu tư');
    expect(resolveProfileDepartment('user', '', 'locked')).toBeNull();
  });

  it('parses Vietnamese formatted money strings and numbers', () => {
    expect(parseMoneyOrNull(500000000)).toBe(500000000);
    expect(parseMoneyOrNull('1.250.000.000')).toBe(1250000000);
    expect(parseMoneyOrNull('1,250,000,000')).toBe(1250000000);
    expect(parseMoneyOrNull('')).toBeNull();
    expect(parseMoneyOrNull(null)).toBeNull();
    expect(parseMoneyOrNull('abc')).toBeNull();
  });

  it('rewrites V2 NAS storage URLs while keeping bundled templates and external URLs intact', () => {
    expect(rewriteAttachmentUrl('https://old-tunnel.trycloudflare.com/api/storage/files/QD_01.pdf')).toBe(
      '/api/storage/files/dauthau/QD_01.pdf',
    );
    expect(rewriteAttachmentUrl('/api/storage/files/file%20a.docx')).toBe(
      '/api/storage/files/dauthau/file%20a.docx',
    );
    expect(rewriteAttachmentUrl('/uploads/ho_so_123.pdf')).toBe(
      '/api/storage/files/dauthau/ho_so_123.pdf',
    );
    expect(rewriteAttachmentUrl('./bieu_mau_goc/01_Ke_hoach_va_Du_toan_Nhiem_vu/BM01A.docx')).toBe(
      './bieu_mau_goc/01_Ke_hoach_va_Du_toan_Nhiem_vu/BM01A.docx',
    );
    expect(rewriteAttachmentUrl('https://docs.google.com/document/d/abc/edit')).toBe(
      'https://docs.google.com/document/d/abc/edit',
    );
  });

  it('flattens real SCE v2 { profiles, appData } nested missions/packages/steps/logs', () => {
    const bundle = extractV2Bundle({
      profiles: [
        {
          id: 1,
          email: 'hoang@sce.vn',
          password_hash: '$2a$10$hash1',
          fullname: 'Vũ Xuân Hoàng',
          role: 'admin',
          department: 'Phòng Xúc tiến đầu tư',
          is_active: true,
        },
        {
          id: 2,
          email: 'lanhdao@sce.vn',
          password_hash: '$2a$10$hash2',
          fullname: 'Nguyễn Giám Đốc',
          role: 'leader',
          department: '',
          is_active: false,
        },
      ],
      appData: {
        missions: [
          {
            id: 1710000001,
            name: 'Nhiệm vụ xúc tiến đầu tư 2026',
            deadline: '31/12/2026',
            owner: 'Vũ Xuân Hoàng',
            department: 'Phòng Xúc tiến đầu tư',
            completed: false,
            packages: [
              {
                id: 1710000002,
                name: 'Gói tư vấn tổ chức hội nghị',
                startDate: '01/04/2026',
                processTitle: 'Quy trình Chỉ định thầu',
                biddingMethod: 'Chỉ định thầu rút gọn',
                contractType: 'Trọn gói',
                owner: 'Vũ Xuân Hoàng',
                department: 'Phòng Xúc tiến đầu tư',
                budget: '1.250.000.000',
                winningBid: '1.180.000.000',
                contractor: 'Công ty ABC',
                contractDate: '20/05/2026',
                note: 'Ưu tiên triển khai trong quý II',
                completed: false,
                archived: false,
                logs: ['Khởi tạo nhiệm vụ cụ thể theo quy trình', '   '],
                steps: [
                  {
                    name: 'Tờ trình phê duyệt Kế hoạch kèm dự toán',
                    deadline: '02/04/2026',
                    originalDays: 2,
                    originalDayType: 'workday',
                    completed: true,
                    completedBy: 'Vũ Xuân Hoàng',
                    links: [
                      {
                        name: 'Tờ trình.pdf',
                        url: 'https://old-tunnel.trycloudflare.com/api/storage/files/To_trinh_01.pdf',
                      },
                    ],
                    templateForm: {
                      name: 'BM01A.docx',
                      url: './bieu_mau_goc/01_Ke_hoach_va_Du_toan_Nhiem_vu/BM01A.docx',
                    },
                  },
                ],
              },
            ],
          },
        ],
        holidays: [{ holiday_date: '30/04/2026', name: 'Giải phóng miền Nam', kind: 'holiday' }],
      },
    });

    expect(bundle.profiles).toHaveLength(2);
    expect(bundle.missions).toHaveLength(1);
    expect(bundle.missions[0]!.owner_name).toBe('Vũ Xuân Hoàng');
    expect(bundle.packages).toHaveLength(1);
    expect(bundle.packages[0]!.mission_id).toBe('1710000001');
    expect(bundle.packages[0]!.owner_name).toBe('Vũ Xuân Hoàng');
    expect(bundle.steps).toHaveLength(1);
    expect(bundle.steps[0]!.package_id).toBe('1710000002');
    expect(bundle.steps[0]!.days).toBe(2);
    expect(bundle.steps[0]!.day_type).toBe('workday');
    expect(bundle.steps[0]!.completed_by_name).toBe('Vũ Xuân Hoàng');
    expect(bundle.activity).toHaveLength(1);
    expect(bundle.activity[0]!.text).toBe('Khởi tạo nhiệm vụ cụ thể theo quy trình');
    expect(bundle.holidays).toHaveLength(1);
  });

  it('imports V2 bundle idempotently into full PostgreSQL/PGlite schema including admin with department', async () => {
    const pglite = new PGlite();
    const bootstrapSql = readFileSync(join(process.cwd(), 'nas-backend', 'sql', '0000_nas_auth_bootstrap.sql'), 'utf8');
    await pglite.exec(bootstrapSql);

    const migDir = join(process.cwd(), 'supabase', 'migrations');
    const files = readdirSync(migDir).filter((f) => /^\d{4,14}_.*\.sql$/.test(f)).sort();
    for (const f of files) {
      await pglite.exec(readFileSync(join(migDir, f), 'utf8'));
    }

    // Simulate pre-existing FIRST_ADMIN_EMAIL created by NAS startup before V2 import
    await pglite.exec(`
      insert into auth.users (id, email, password_hash, raw_user_meta_data)
      values ('00000000-0000-4000-8000-000000000001', 'admin@sce.vn', '$2a$10$nasinit', '{"fullname":"Admin NAS"}');
    `);

    const bundle = extractV2Bundle({
      profiles: [
        {
          id: 1,
          email: 'blackrider232@gmail.com',
          password_hash: '$2a$10$legacyhoanghash',
          fullname: 'Vũ Xuân Hoàng',
          role: 'admin',
          department: 'Phòng Xúc tiến đầu tư',
          is_active: true,
        },
        {
          id: 2,
          email: 'gd@sce.vn',
          password_hash: '$2a$10$leaderhash',
          fullname: 'Giám đốc Trung tâm',
          role: 'leader',
          department: '',
          is_active: true,
        },
        {
          id: 3,
          email: 'tp@sce.vn',
          password_hash: '$2a$10$deptleaderhash',
          fullname: 'Trưởng phòng XTDT',
          role: 'dept_leader',
          department: 'Phòng Xúc tiến đầu tư',
          is_active: true,
        },
        {
          id: 4,
          email: 'pending@sce.vn',
          password_hash: '$2a$10$lockedhash',
          fullname: 'Cán bộ tạm khóa',
          role: 'user',
          department: '',
          is_active: false,
        },
      ],
      appData: {
        missions: [
          {
            id: 9001,
            name: 'Kế hoạch Xúc tiến đầu tư năm 2026',
            deadline: '31/12/2026',
            owner: 'Vũ Xuân Hoàng',
            department: '',
            completed: false,
            packages: [
              {
                id: 9002,
                name: 'Gói thầu in ấn tài liệu XTDT',
                startDate: '15/04/2026',
                processTitle: 'Quy trình Chỉ định thầu',
                biddingMethod: 'Chỉ định thầu rút gọn',
                contractType: 'Trọn gói',
                owner: 'Vũ Xuân Hoàng',
                department: '',
                budget: '350.000.000',
                winningBid: '340.000.000',
                contractor: 'Công ty In Hà Nội',
                contractDate: '25/04/2026',
                note: 'Đã ký hợp đồng',
                completed: false,
                archived: false,
                logs: ['Khởi tạo gói thầu V2'],
                steps: [
                  {
                    name: 'Tờ trình phê duyệt Kế hoạch kèm dự toán',
                    deadline: '16/04/2026',
                    originalDays: 1,
                    originalDayType: 'workday',
                    completed: false,
                    links: [],
                    templateForm: {
                      name: 'Custom_V2.docx',
                      url: 'https://v2-tunnel.trycloudflare.com/api/storage/files/Custom_V2.docx',
                      type: 'file',
                      updatedAt: '2026-04-16T00:00:00Z',
                      updatedBy: 'Vũ Xuân Hoàng',
                    },
                  },
                  {
                    name: 'Kế hoạch và dự toán (Giám đốc Trung tâm)',
                    deadline: '17/04/2026',
                    originalDays: 1,
                    originalDayType: 'workday',
                    completed: true,
                    completedBy: 'Vũ Xuân Hoàng',
                    completedAt: '16/04/2026 10:15',
                    links: [
                      {
                        name: 'To_trinh.pdf',
                        url: 'https://v2-tunnel.trycloudflare.com/api/storage/files/To_trinh.pdf',
                      },
                    ],
                    templateForm: {
                      name: 'BM01B.docx',
                      url: './bieu_mau_goc/01_Ke_hoach_va_Du_toan_Nhiem_vu/BM01B.docx',
                    },
                  },
                ],
              },
            ],
          },
        ],
        holidays: [{ holiday_date: '02/09/2026', name: 'Quốc khánh', kind: 'holiday' }],
      },
    });

    const firstRun = await importV2Bundle(pglite, bundle);
    const secondRun = await importV2Bundle(pglite, bundle);

    expect(firstRun).toEqual({
      profiles: 4,
      missions: 1,
      packages: 1,
      steps: 2,
      activity: 1,
      files: 0,
    });
    expect(secondRun).toEqual(firstRun);

    const profilesRes = await pglite.query<{ email: string; role: string; department: string | null; status: string }>(
      `select email, role, department, status from public.sce_tcsk_profiles where email = 'blackrider232@gmail.com'`,
    );
    expect(profilesRes.rows[0]).toEqual({
      email: 'blackrider232@gmail.com',
      role: 'admin',
      department: null,
      status: 'active',
    });

    const authRes = await pglite.query<{ password_hash: string }>(
      `select password_hash from auth.users where email = 'blackrider232@gmail.com'`,
    );
    expect(authRes.rows[0]?.password_hash).toBe('$2a$10$legacyhoanghash');

    const pkgRes = await pglite.query<{ department: string | null; budget: string; owner_name: string }>(
      `select department, budget::text as budget, owner_name from public.sce_tcsk_bid_packages`,
    );
    expect(pkgRes.rows[0]).toEqual({
      department: 'Phòng Xúc tiến đầu tư',
      budget: '350000000',
      owner_name: 'Vũ Xuân Hoàng',
    });

    const stepRes = await pglite.query<{
      completed: boolean;
      links: Array<{ name: string; url: string }>;
      template_form: { name: string; url: string } | null;
    }>(`select completed, links, template_form from public.sce_tcsk_bid_steps order by sort asc`);
    expect(stepRes.rows).toHaveLength(2);
    expect(stepRes.rows[0]?.completed).toBe(false);
    expect(stepRes.rows[0]?.template_form?.url).toBe('/api/storage/files/dauthau/Custom_V2.docx');
    expect(stepRes.rows[1]?.completed).toBe(true);
    expect(stepRes.rows[1]?.links[0]?.url).toBe('/api/storage/files/dauthau/To_trinh.pdf');
  });
});
