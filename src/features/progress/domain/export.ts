// The legacy "Xuất báo cáo Excel / CSV" columns (m2 §4.4), one definition for
// both formats. Strings pass through safeSpreadsheetText in toCsv and the
// xlsx writer, so a name starting with "=" stays text (m2 BUG-41).

import { fileDateStamp } from '@/core/dates';
import { toCsv } from '@/core/text';
import { EVENT_TYPES } from '@/core/vocab';
import type { Instant } from '@/core/brand';
import { statusLabel, type PlanSummary } from './dashboard';

export const EXPORT_COLUMNS: ReadonlyArray<{ header: string; width: number; value: (row: PlanSummary, i: number) => string | number }> = [
  { header: 'STT', width: 6, value: (_r, i) => i + 1 },
  { header: 'Tên sự kiện', width: 44, value: (r) => r.plan.event.name },
  { header: 'Loại hình', width: 16, value: (r) => EVENT_TYPES[r.plan.event.type].short },
  { header: 'Ngày tổ chức T0', width: 14, value: (r) => r.plan.event.eventDate },
  { header: 'Địa điểm', width: 30, value: (r) => r.plan.event.location },
  { header: 'Phòng chủ trì', width: 28, value: (r) => r.plan.event.department },
  { header: 'Người phụ trách', width: 22, value: (r) => r.plan.event.leadPerson },
  { header: 'Tổng bước việc', width: 10, value: (r) => r.progress.total },
  { header: 'Đã hoàn thành', width: 12, value: (r) => r.progress.done },
  { header: 'Việc quá hạn', width: 10, value: (r) => r.progress.overdue },
  { header: 'Tỷ lệ %', width: 9, value: (r) => `${r.progress.percent}%` },
  { header: 'Trạng thái', width: 16, value: statusLabel },
];

/** 'SCE_BaoCao_TienDo_SuKien_2026-11-04', dated in VN time (m2 BUG-31). */
export function exportFileStem(now?: Instant): string {
  return `SCE_BaoCao_TienDo_SuKien_${fileDateStamp(now)}`;
}

export function eventsCsv(rows: ReadonlyArray<PlanSummary>): Blob {
  return toCsv(rows, EXPORT_COLUMNS);
}
