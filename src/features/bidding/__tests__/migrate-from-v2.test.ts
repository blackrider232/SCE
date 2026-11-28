import { describe, expect, it } from 'vitest';
import {
  extractV2Bundle,
  parseIso,
  parseMoneyOrNull,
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
                logs: [
                  'Khởi tạo nhiệm vụ cụ thể theo quy trình',
                  '   ',
                ],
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
});
