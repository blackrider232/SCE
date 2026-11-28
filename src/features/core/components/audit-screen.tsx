'use client';

// /admin/audit: read-only, newest first, filters in the URL so a view can be
// shared by link (core B18). Each filter applies as soon as it changes. Every summary renders as React text (core B29).

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { Button, DataTable, DateInput, FilterBar, Form, FormField, MenuButton, downloadXlsx, useToast, useZodForm, xlsxSheet, type Column } from '@/components/ui';
import type { EventId, IsoDate } from '@/core/brand';
import { formatVNTime, parseIsoDate, todayVN } from '@/core/dates';
import type { AuditEntry, AuditFilter } from '../server/reads';

/** What each feature's audit entity means; anything else shows as stored. */
const ENTITY_LABELS: Readonly<Record<string, string>> = {
  profile: 'Tài khoản', backup: 'Sao lưu', settings: 'Tham số hệ thống', holidays: 'Ngày nghỉ lễ',
  event: 'Sự kiện', group: 'Nhóm việc', step: 'Bước việc', guest: 'Khách mời', template: 'Biểu mẫu',
  checkin: 'Check-in', seat: 'Chỗ ngồi', seating: 'Chỗ ngồi', booth: 'Gian hàng', master_contact: 'CSDL khách & DN',
  rsvp_form: 'Phiếu RSVP', rsvp_response: 'Phản hồi RSVP', email_campaign: 'Đợt gửi thư', mailbox: 'Hòm thư gửi',
  event_hall: 'Hội trường sự kiện', hall_template: 'Hội trường mẫu', press_release: 'Thông cáo báo chí',
  media_clipping: 'Tin bài', daily_report: 'Báo cáo hằng ngày', user: 'Tài khoản', legacy: 'Dữ liệu cũ',
};
export const entityLabel = (entity: string) => ENTITY_LABELS[entity] ?? entity;

/** Stored actions are upper case ("CẬP NHẬT SỰ KIỆN"); shown in sentence case, keeping the acronyms. */
const ACRONYMS = new Set(['CSDL', 'RSVP', 'CSV', 'QR', 'MOU', 'UBND', 'SCE', 'BGĐ', 'TP', 'DN']);
export function actionLabel(action: string): string {
  const words = action.split(' ').map((w, i) => {
    if (ACRONYMS.has(w)) return w;
    const lower = w.toLocaleLowerCase('vi');
    if (lower === 'google') return 'Google';
    return i === 0 ? lower.charAt(0).toLocaleUpperCase('vi') + lower.slice(1) : lower;
  });
  return words.join(' ');
}

const rangeSchema = z.object({
  from: z.string().refine((v) => v === '' || parseIsoDate(v) !== null, 'Ngày không hợp lệ'),
  to: z.string().refine((v) => v === '' || parseIsoDate(v) !== null, 'Ngày không hợp lệ'),
}).refine((v) => !v.from || !v.to || v.from <= v.to, { path: ['to'], message: 'Chọn ngày sau Từ ngày' });

/** The query string of a filter (and an optional page cursor). */
export function auditHref(filter: AuditFilter, before?: number): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(filter)) if (v) q.set(k, String(v));
  if (before) q.set('before', String(before));
  const s = q.toString();
  return s ? `/admin/audit?${s}` : '/admin/audit';
}

export interface AuditScreenProps {
  rows: ReadonlyArray<AuditEntry>;
  filter: AuditFilter;
  before: number | null;
  nextBefore: number | null;
  facets: { actions: ReadonlyArray<string>; entities: ReadonlyArray<string> };
  events: ReadonlyArray<{ id: EventId; name: string }>;
}

const SEARCH_DELAY_MS = 400;

export function AuditScreen({ rows, filter, before, nextBefore, facets, events }: AuditScreenProps) {
  const router = useRouter();
  const toast = useToast();
  const eventName = new Map<string, string>(events.map((e) => [e.id, e.name]));
  const filtered = Object.values(filter).some(Boolean);
  /** Every change applies at once: a new address, read on the server. */
  const apply = (patch: Partial<AuditFilter>) => router.push(auditHref({ ...filter, ...patch }));

  // The email search applies after a short pause in typing (or on Enter), not on every key. `sent` is what the box
  // last put in the address; a filter that changes otherwise ("Bỏ lọc", Back) refills the box.
  const [actor, setActor] = useState(filter.actor ?? '');
  const [sent, setSent] = useState(filter.actor ?? '');
  const [seen, setSeen] = useState(filter);
  if (seen !== filter) {
    setSeen(filter);
    const now = filter.actor ?? '';
    if (now !== sent) {
      setActor(now);
      setSent(now);
    }
  }
  const pushActor = (value: string) => {
    const next = value.trim();
    setSent(next);
    router.push(auditHref({ ...filter, actor: next || undefined }));
  };
  useEffect(() => {
    if (actor.trim() === sent) return;
    const t = window.setTimeout(() => pushActor(actor), SEARCH_DELAY_MS);
    return () => window.clearTimeout(t);
  });

  const exportRows = async () => {
    await downloadXlsx(`nhat-ky-kiem-toan-${todayVN()}.xlsx`, [
      xlsxSheet({
        name: 'Nhật ký',
        title: { lines: ['NHẬT KÝ KIỂM TOÁN', filtered ? 'Theo bộ lọc đang chọn' : 'Mới nhất trước'] },
        columns: [
          { header: 'Thời điểm', width: 20, value: (a) => formatVNTime(a.at, { withDate: true }) },
          { header: 'Người thực hiện', width: 30, value: (a) => a.actorEmail ?? 'Hệ thống' },
          { header: 'Hành động', width: 30, value: (a) => actionLabel(a.action) },
          { header: 'Chi tiết', width: 70, value: (a) => a.summary },
          { header: 'Đối tượng', width: 18, value: (a) => (a.entity ? entityLabel(a.entity) : null) },
          { header: 'Sự kiện', width: 36, value: (a) => (a.eventId ? (eventName.get(a.eventId) ?? 'Sự kiện đã xóa') : null) },
        ],
        rows,
        autoFilter: true,
        freezeHeader: true,
      }),
    ]);
    toast.success(`Đã xuất ${rows.length} dòng nhật ký đang hiển thị.`);
  };

  const columns: Column<AuditEntry>[] = [
    {
      id: 'what', header: 'Hành động',
      cell: (a) => (
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium text-ink">{actionLabel(a.action)}</p>
          <p className="whitespace-pre-wrap break-words text-sm text-ink-2">{a.summary}</p>
        </div>
      ),
    },
    {
      id: 'who', header: 'Người thực hiện',
      cell: (a) => (
        <div className="min-w-0">
          <p className="text-sm tabular-nums text-ink">{formatVNTime(a.at, { withDate: true })}</p>
          <p className="break-all text-xs text-ink-2">{a.actorEmail ?? 'Hệ thống'}</p>
        </div>
      ),
    },
    {
      id: 'target', header: 'Đối tượng', hideOnMobile: true,
      cell: (a) => (
        <div className="space-y-0.5 text-sm">
          {a.entity && <p className="text-ink-2">{entityLabel(a.entity)}</p>}
          {a.eventId && <p className="text-ink">{eventName.get(a.eventId) ?? 'Sự kiện đã xóa'}</p>}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <FilterBar
        search={{
          value: actor, onChange: setActor, label: 'Người thực hiện', placeholder: 'Một phần email, ví dụ nguyenvana@',
          onSubmit: pushActor,
        }}
        filters={[
          { id: 'action', label: 'Hành động', value: filter.action ?? '', onChange: (v) => apply({ action: v || undefined }), options: [{ value: '', label: 'Tất cả hành động' }, ...facets.actions.map((x) => ({ value: x, label: actionLabel(x) }))] },
          { id: 'entity', label: 'Đối tượng', value: filter.entity ?? '', onChange: (v) => apply({ entity: v || undefined }), options: [{ value: '', label: 'Tất cả đối tượng' }, ...facets.entities.map((x) => ({ value: x, label: entityLabel(x) }))] },
          { id: 'event', label: 'Sự kiện', value: filter.eventId ?? '', onChange: (v) => apply({ eventId: (v || undefined) as EventId | undefined }), options: [{ value: '', label: 'Tất cả sự kiện' }, ...events.map((e) => ({ value: e.id, label: e.name }))] },
        ]}
      />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <DateRange key={`${filter.from ?? ''}|${filter.to ?? ''}`} from={filter.from} to={filter.to} onApply={(range) => apply(range)} />
        <div className="flex flex-wrap items-center gap-2">
          {filtered && <Button variant="ghost" icon="x" href="/admin/audit">Bỏ lọc</Button>}
          <MenuButton
            label="Xuất"
            icon="download"
            items={[{ id: 'xlsx', label: `Excel: ${rows.length} dòng đang hiển thị`, icon: 'file-spreadsheet', disabled: rows.length === 0, onSelect: () => void exportRows() }]}
          />
        </div>
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(a) => String(a.id)}
        empty={{ icon: 'list-check', title: filtered ? 'Không có nhật ký khớp bộ lọc' : 'Chưa có nhật ký hoạt động nào', text: filtered ? 'Đổi hoặc bỏ bộ lọc.' : undefined }}
      />
      {(before || nextBefore) && (
        <nav aria-label="Trang nhật ký" className="flex flex-wrap justify-between gap-2">
          {before ? <Button variant="secondary" icon="arrow-left" href={auditHref(filter)}>Về mới nhất</Button> : <span />}
          {nextBefore && <Button variant="secondary" icon="chevron-right" href={auditHref(filter, nextBefore)}>Cũ hơn</Button>}
        </nav>
      )}
    </div>
  );
}

/** Từ ngày / Đến ngày, applied as soon as a complete, ordered range is picked. Remounted when the address changes. */
function DateRange({ from, to, onApply }: { from?: IsoDate; to?: IsoDate; onApply: (range: { from?: IsoDate; to?: IsoDate }) => void }) {
  const form = useZodForm(rangeSchema, { defaultValues: { from: from ?? '', to: to ?? '' } });
  useEffect(() => {
    const sub = form.watch((v) => {
      const parsed = rangeSchema.safeParse(v);
      if (!parsed.success) {
        void form.trigger();
        return;
      }
      const next = { from: (parsed.data.from || undefined) as IsoDate | undefined, to: (parsed.data.to || undefined) as IsoDate | undefined };
      if (next.from !== from || next.to !== to) onApply(next);
    });
    return () => sub.unsubscribe();
  }, [form, from, to, onApply]);
  return (
    <Form form={form} onSubmit={() => undefined} className="flex flex-wrap items-start gap-3">
      <div className="w-40">
        <FormField label="Từ ngày" name="from"><DateInput name="from" /></FormField>
      </div>
      <div className="w-40">
        <FormField label="Đến ngày" name="to"><DateInput name="to" /></FormField>
      </div>
    </Form>
  );
}
