// Word (.docx) template variable builder & JSZip XML mail-merge helpers, ported cleanly from SCE v2.

import JSZip from 'jszip';
import { readMoneyToVietnameseWords } from '@/core/money';
import type { SystemSettings } from '@/core/settings';
import type { BidPackage, BidStep, LinkRef, Mission, TemplateForm } from '../contract';

export const BIDDING_METHODS = [
  'Đấu thầu rộng rãi qua mạng một giai đoạn một túi hồ sơ',
  'Đấu thầu rộng rãi qua mạng một giai đoạn hai túi hồ sơ',
  'Chỉ định thầu rút gọn',
  'Mua sắm dưới 100 triệu',
] as const;

export const CONTRACT_TYPES = ['Trọn gói', 'Đơn giá cố định'] as const;

export function defaultBiddingMethodForProcess(keyOrTitle: string): string {
  const s = keyOrTitle.toLowerCase();
  if (s.includes('chi_dinh_thau') || s.includes('chỉ định thầu')) return 'Chỉ định thầu rút gọn';
  if (s.includes('rong_rai_cntt') || s.includes('hai túi')) return 'Đấu thầu rộng rãi qua mạng một giai đoạn hai túi hồ sơ';
  if (s.includes('rong_rai') || s.includes('một túi') || s.includes('rộng rãi')) return 'Đấu thầu rộng rãi qua mạng một giai đoạn một túi hồ sơ';
  if (s.includes('duoi_100tr') || s.includes('dưới 100') || s.includes('dưới 50')) return 'Mua sắm dưới 100 triệu';
  return BIDDING_METHODS[0];
}

export const STEP_TEMPLATE_VAR_DEFS = [
  { key: 'CO_QUAN_CHU_QUAN', label: 'Cơ quan chủ quản' },
  { key: 'TEN_TRUNG_TAM', label: 'Tên Trung tâm (IN HOA)' },
  { key: 'TEN_TRUNG_TAM_THUONG', label: 'Tên Trung tâm (thường)' },
  { key: 'PHONG_CHU_TRI', label: 'Phòng chủ trì' },
  { key: 'PHONG_CHU_TRI_HOA', label: 'Phòng chủ trì (IN HOA)' },
  { key: 'MA_PHONG', label: 'Mã viết tắt phòng' },
  { key: 'TEN_NHIEM_VU', label: 'Tên Nhiệm vụ chính' },
  { key: 'TEN_GOI_THAU', label: 'Tên Gói thầu / NV cụ thể' },
  { key: 'HINH_THUC_LCNT', label: 'Hình thức lựa chọn nhà thầu' },
  { key: 'LOAI_HOP_DONG', label: 'Loại hợp đồng' },
  { key: 'GIA_DU_TOAN', label: 'Giá dự toán (số)' },
  { key: 'GIA_DU_TOAN_BANG_CHU', label: 'Giá dự toán (bằng chữ)' },
  { key: 'NHA_THAU', label: 'Nhà thầu trúng thầu' },
  { key: 'GIA_TRUNG_THAU', label: 'Giá trúng thầu (số)' },
  { key: 'GIA_TRUNG_THAU_BANG_CHU', label: 'Giá trúng thầu (bằng chữ)' },
  { key: 'CHUYEN_VIEN', label: 'Chuyên viên phụ trách' },
  { key: 'TEN_BUOC', label: 'Tên bước công việc' },
  { key: 'NGAY_THANG_NAM', label: 'Ngày... tháng... năm...' },
  { key: 'NGAY', label: 'Ngày hiện tại (dd)' },
  { key: 'THANG', label: 'Tháng hiện tại (mm)' },
  { key: 'NAM', label: 'Năm hiện tại (yyyy)' },
  { key: 'TEN_SU_KIEN', label: 'Tên sự kiện liên kết (nếu có)' },
] as const;

export const QUICK_COPY_FIELDS = [
  { key: 'CO_QUAN_CHU_QUAN', label: 'Cơ quan chủ quản', full: false },
  { key: 'TEN_TRUNG_TAM', label: 'Tên Trung tâm', full: false },
  { key: 'PHONG_CHU_TRI', label: 'Phòng chủ trì', full: false },
  { key: 'MA_PHONG', label: 'Mã phòng', full: false },
  { key: 'TEN_NHIEM_VU', label: 'Tên Nhiệm vụ chính', full: true },
  { key: 'TEN_GOI_THAU', label: 'Tên Gói thầu / NV cụ thể', full: true },
  { key: 'HINH_THUC_LCNT', label: 'Hình thức LCNT', full: true },
  { key: 'LOAI_HOP_DONG', label: 'Loại hợp đồng', full: false },
  { key: 'CHUYEN_VIEN', label: 'Chuyên viên', full: false },
  { key: 'GIA_DU_TOAN', label: 'Giá dự toán (số)', full: false },
  { key: 'GIA_DU_TOAN_BANG_CHU', label: 'Dự toán (bằng chữ)', full: true },
  { key: 'NHA_THAU', label: 'Nhà thầu trúng thầu', full: false },
  { key: 'GIA_TRUNG_THAU', label: 'Giá trúng thầu (số)', full: false },
  { key: 'GIA_TRUNG_THAU_BANG_CHU', label: 'Giá trúng (bằng chữ)', full: true },
  { key: 'NGAY_THANG_NAM', label: 'Ngày tháng năm', full: false },
] as const;

export function departmentShortCode(deptName: string | null | undefined): string {
  const lower = String(deptName || '').toLowerCase();
  if (lower.includes('xúc tiến đầu tư')) return 'XTĐT';
  if (lower.includes('hành chính')) return 'HCTC';
  if (lower.includes('phát triển doanh nghiệp') || lower.includes('hỗ trợ doanh nghiệp')) return 'PTDN';
  if (lower.includes('tư vấn doanh nghiệp') || lower.includes('thông tin')) return 'TVDN';
  if (lower.includes('giám đốc')) return 'BGĐ';
  return 'TTXT';
}

function formatMoneyDisplayForDoc(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount) || amount <= 0) {
    return '........................ đồng';
  }
  const digits = String(Math.round(amount));
  return `${digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đồng`;
}

function formatMoneyWordsForDoc(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount) || amount <= 0) {
    return '........................................................';
  }
  return readMoneyToVietnameseWords(amount) ?? '........................................................';
}

function toSentenceAgencyName(upper: string): string {
  if (upper === 'TRUNG TÂM XÚC TIẾN ĐẦU TƯ VÀ HỖ TRỢ DOANH NGHIỆP HÀ NỘI') {
    return 'Trung tâm Xúc tiến đầu tư và Hỗ trợ doanh nghiệp Hà Nội';
  }
  const lower = upper.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function buildPackageTemplateVariables(args: {
  mission?: Pick<Mission, 'name' | 'ownerName' | 'department'> | null;
  pkg: Pick<
    BidPackage,
    'name' | 'processTitle' | 'biddingMethod' | 'contractType' | 'budget' | 'winningBid' | 'contractor' | 'ownerName' | 'department'
  >;
  step?: Pick<BidStep, 'name'> | null;
  eventName?: string | null;
  settings?: Pick<SystemSettings, 'parentAgency' | 'agencyName'> | null;
  todayIso?: string;
}): Record<string, string> {
  const { mission, pkg, step, eventName, settings, todayIso } = args;
  const parentAgency = (settings?.parentAgency || 'SỞ TÀI CHÍNH HÀ NỘI').toUpperCase();
  const agencyUpper = (settings?.agencyName || 'TRUNG TÂM XÚC TIẾN ĐẦU TƯ VÀ HỖ TRỢ DOANH NGHIỆP HÀ NỘI').toUpperCase();
  const dept = pkg.department || mission?.department || 'Phòng Xúc tiến đầu tư';

  let dd = '....';
  let mm = '....';
  let yyyy = String(new Date().getFullYear());
  if (todayIso && /^\d{4}-\d{2}-\d{2}/.test(todayIso)) {
    yyyy = todayIso.slice(0, 4);
    mm = todayIso.slice(5, 7);
    dd = todayIso.slice(8, 10);
  } else {
    const now = new Date();
    dd = String(now.getDate()).padStart(2, '0');
    mm = String(now.getMonth() + 1).padStart(2, '0');
    yyyy = String(now.getFullYear());
  }

  return {
    CO_QUAN_CHU_QUAN: parentAgency,
    TEN_TRUNG_TAM: agencyUpper,
    TEN_TRUNG_TAM_THUONG: toSentenceAgencyName(agencyUpper),
    PHONG_CHU_TRI: dept,
    PHONG_CHU_TRI_HOA: dept.toUpperCase(),
    MA_PHONG: departmentShortCode(dept),
    TEN_NHIEM_VU: mission?.name?.trim() || '............................................',
    TEN_GOI_THAU: pkg.name?.trim() || '............................................',
    HINH_THUC_LCNT: pkg.biddingMethod?.trim() || defaultBiddingMethodForProcess(pkg.processTitle) || '........................',
    LOAI_HOP_DONG: pkg.contractType?.trim() || CONTRACT_TYPES[0],
    GIA_DU_TOAN: formatMoneyDisplayForDoc(pkg.budget),
    GIA_DU_TOAN_BANG_CHU: formatMoneyWordsForDoc(pkg.budget),
    NHA_THAU: pkg.contractor?.trim() || '............................................',
    GIA_TRUNG_THAU: formatMoneyDisplayForDoc(pkg.winningBid),
    GIA_TRUNG_THAU_BANG_CHU: formatMoneyWordsForDoc(pkg.winningBid),
    CHUYEN_VIEN: pkg.ownerName?.trim() || mission?.ownerName?.trim() || '........................',
    TEN_BUOC: step?.name || '',
    NGAY: dd,
    THANG: mm,
    NAM: yyyy,
    NGAY_THANG_NAM: `ngày ${dd} tháng ${mm} năm ${yyyy}`,
    TEN_SU_KIEN: eventName?.trim() || '............................................',
  };
}

function escapeXmlValue(value: string): string {
  return value
    .replace(/[\r\n]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Merges Microsoft Word XML runs split across `{{VARIABLE}}` placeholders and substitutes every key in `vars`.
 */
export function mergeDocxXmlVariables(xmlString: string, vars: Readonly<Record<string, string>>): string {
  if (!xmlString) return xmlString;
  let merged = xmlString.replace(/\{\{(?:<[^>]*>|[A-Z0-9_\s]){1,2000}\}\}/g, (match) =>
    match.replace(/<[^>]*>/g, '').replace(/\s+/g, ''),
  );
  for (const [key, val] of Object.entries(vars)) {
    const token = `{{${key}}}`;
    if (merged.includes(token)) {
      merged = merged.split(token).join(escapeXmlValue(String(val ?? '')));
    }
  }
  return merged;
}

export async function fillDocxArrayBuffer(
  buf: ArrayBuffer | Uint8Array,
  vars: Readonly<Record<string, string>>,
): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(buf);
  const xmlFiles = Object.keys(zip.files).filter(
    (name) => /^word\/(document|header\d*|footer\d*)\.xml$/i.test(name) && !zip.files[name]?.dir,
  );
  for (const fileName of xmlFiles) {
    const file = zip.file(fileName);
    if (!file) continue;
    const content = await file.async('string');
    const updated = mergeDocxXmlVariables(content, vars);
    zip.file(fileName, updated);
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export function isDocxTemplateForm(tf: TemplateForm | null | undefined): boolean {
  if (!tf || !tf.url) return false;
  const lowerName = (tf.name || '').toLowerCase();
  const rawUrl = (tf.url || '').toLowerCase();
  if (lowerName.endsWith('.docx')) return true;
  if (rawUrl.includes('docs.google.com/document/d/')) return true;
  return (rawUrl.split(/[?#]/)[0] ?? '').endsWith('.docx');
}

export function isPdfLink(link: Pick<LinkRef, 'name' | 'url'> | null | undefined): boolean {
  if (!link) return false;
  const lowerName = (link.name || '').trim().toLowerCase();
  const urlNoQuery = (link.url || '').trim().toLowerCase().split(/[?#]/)[0] ?? '';
  return lowerName.endsWith('.pdf') || urlNoQuery.endsWith('.pdf');
}

export function stepHasCompletedPdf(step: Pick<BidStep, 'links'>): boolean {
  return step.links.some(isPdfLink);
}
