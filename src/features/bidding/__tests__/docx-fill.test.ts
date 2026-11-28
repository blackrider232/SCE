import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import type { Instant, IsoDate, SafeUrl, Version, Vnd } from '@/core/brand';
import type { BidPackage, BidStep, Mission, MissionId, PackageId, StepId } from '../contract';
import {
  buildPackageTemplateVariables,
  defaultBiddingMethodForProcess,
  departmentShortCode,
  fillDocxArrayBuffer,
  isDocxTemplateForm,
  isPdfLink,
  mergeDocxXmlVariables,
  stepHasCompletedPdf,
} from '../domain/docx-fill';

const MISSION: Mission = {
  id: 'm1' as MissionId,
  name: 'Nâng cấp cổng thông tin xúc tiến đầu tư 2026',
  deadline: '2026-12-31' as IsoDate,
  ownerUserId: null,
  ownerName: 'Nguyễn Văn A',
  department: 'Phòng Xúc tiến đầu tư',
  completed: false,
  updatedAt: '' as Instant,
  version: 1 as Version,
};

const PKG: BidPackage = {
  id: 'p1' as PackageId,
  missionId: 'm1' as MissionId,
  name: 'Gói thầu số 01: Thuê máy chủ & bản quyền',
  processTitle: 'Quy trình Chỉ định thầu',
  biddingMethod: 'Chỉ định thầu rút gọn',
  contractType: 'Trọn gói',
  eventId: null,
  startDate: '2026-11-06' as IsoDate,
  ownerUserId: null,
  ownerName: 'Nguyễn Văn A',
  department: 'Phòng Xúc tiến đầu tư',
  budget: 1_250_000_000 as Vnd,
  winningBid: 1_180_000_000 as Vnd,
  contractor: 'Công ty Cổ phần Công nghệ HN & Đối tác',
  contractDate: null,
  note: '',
  completed: false,
  archived: false,
  archivedAt: null,
  updatedAt: '' as Instant,
  version: 1 as Version,
};

describe('docx-fill', () => {
  it('derives department short codes, default bidding method, and template variables', () => {
    expect(departmentShortCode('Phòng Xúc tiến đầu tư')).toBe('XTĐT');
    expect(departmentShortCode('Phòng Hành chính - Tổ chức')).toBe('HCTC');
    expect(defaultBiddingMethodForProcess('chi_dinh_thau')).toBe('Chỉ định thầu rút gọn');
    expect(defaultBiddingMethodForProcess('rong_rai_cntt')).toContain('hai túi');

    const vars = buildPackageTemplateVariables({
      mission: MISSION,
      pkg: PKG,
      step: { name: 'Lập tờ trình' },
      todayIso: '2026-11-28',
    });
    expect(vars.CO_QUAN_CHU_QUAN).toBe('SỞ TÀI CHÍNH HÀ NỘI');
    expect(vars.MA_PHONG).toBe('XTĐT');
    expect(vars.GIA_DU_TOAN).toBe('1.250.000.000 đồng');
    expect(vars.GIA_DU_TOAN_BANG_CHU).toBe('Một tỷ hai trăm năm mươi triệu đồng chẵn');
    expect(vars.NGAY_THANG_NAM).toBe('ngày 28 tháng 11 năm 2026');
  });

  it('collapses split Word XML runs inside {{...}} tokens and XML-escapes values', () => {
    const splitXml =
      '<w:p><w:r><w:t>{{NHA</w:t></w:r><w:r><w:t>_THAU}}</w:t></w:r><w:r><w:t> - {{MA_PHONG}}</w:t></w:r></w:p>';
    const merged = mergeDocxXmlVariables(splitXml, {
      NHA_THAU: 'Công ty A & <B>',
      MA_PHONG: 'XTĐT',
    });
    expect(merged).toContain('Công ty A &amp; &lt;B&gt;');
    expect(merged).toContain('XTĐT');
    expect(merged).not.toContain('{{');
  });

  it('fills a real standardized .docx template from public/bieu_mau_goc cleanly', async () => {
    const path = join(process.cwd(), 'public', 'bieu_mau_goc', '01_Ke_hoach_va_Du_toan_Nhiem_vu', 'BM01A.docx');
    const raw = readFileSync(path);
    const vars = buildPackageTemplateVariables({ mission: MISSION, pkg: PKG, todayIso: '2026-11-28' });
    const out = await fillDocxArrayBuffer(raw, vars);
    const zip = await JSZip.loadAsync(out);
    const docXml = await zip.file('word/document.xml')!.async('string');
    expect(docXml).toContain('Phòng Xúc tiến đầu tư');
    expect(docXml).not.toMatch(/\{\{[A-Z0-9_]+\}\}/);
  });

  it('identifies docx forms and PDF completion links accurately', () => {
    expect(isDocxTemplateForm({ name: 'BM01A.docx', url: './bieu_mau_goc/01/BM01A.docx' as SafeUrl })).toBe(true);
    expect(isPdfLink({ name: 'Scan.PDF', url: 'https://example.com/a' as SafeUrl })).toBe(true);
    expect(isPdfLink({ name: 'Tờ trình', url: '/api/storage/files/dauthau/file.pdf?v=1' as SafeUrl })).toBe(true);
    expect(isPdfLink({ name: 'Word', url: '/api/storage/files/dauthau/file.docx' as SafeUrl })).toBe(false);
    const step: BidStep = {
      id: 's1' as StepId,
      packageId: 'p1' as PackageId,
      sort: 10,
      name: 'Bước 1',
      deadline: '2026-11-06' as IsoDate,
      days: 1,
      dayType: 'workday',
      completed: false,
      completedByName: '',
      completedAt: null,
      links: [{ name: 'QD.pdf', url: '/api/storage/files/dauthau/qd.pdf' as SafeUrl }],
      subTasks: [],
      templateForm: null,
      templateStepUid: null,
      isCustom: false,
      version: 1 as Version,
    };
    expect(stepHasCompletedPdf(step)).toBe(true);
  });
});
