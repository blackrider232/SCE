'use client';

// "Sự cố" (m5 §1.5, §3.4): open first, then urgency; the lifecycle
// open -> in progress -> resolved with one row button for the next step,
// reopen and edit in the row menu, and the report dialog (BUG-27, BUG-28).
// A report is recorded in the log; nobody is notified by it.

import { useEffect, useState } from 'react';
import { Button, DataTable, Dialog, Form, FormField, Icon, RowMenu, Select, StatusBadge, Textarea, TextInput, useDialogs, useToast, useZodForm, type Column, type RowMenuItem } from '@/components/ui';
import { newId, type EventId, type Instant } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { nowInstant } from '@/core/dates';
import type { Incident, IncidentStatus } from '../contract';
import { formatAt } from '../domain/desk';
import { INCIDENT_LOCATIONS, INCIDENT_STATUS, URGENCY, formatElapsed, incidentCode, isOpenIncident, nextIncidentStep, sortIncidents } from '../domain/incidents';
import { URGENCY_VALUES, incidentFields, type IncidentDraft } from '../domain/schemas';
import type { LiveScreenData } from '../domain/screen';
import { LiveStatus } from './live-status';

/** The server's render time, moved on every half minute so "đã báo … trước" keeps counting. */
function useClock(initial: Instant): Instant {
  const [now, setNow] = useState(initial);
  useEffect(() => {
    const t = setInterval(() => setNow(nowInstant()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

interface Props {
  data: LiveScreenData;
  /** What the actor may do; `data.can` is already emptied while offline. */
  can: LiveScreenData['can'];
  online: boolean;
  connected: boolean;
  onReport: () => void;
}

export function IncidentLog({ data, can: allowed, online, connected, onReport }: Props) {
  const { incidents, can, event } = data;
  const now = useClock(data.now);
  const run = useCommand();
  const dialogs = useDialogs();
  const [editing, setEditing] = useState<Incident | null>(null);
  const open = incidents.filter(isOpenIncident);
  const urgent = open.filter((i) => i.urgency === 'high').length;

  const move = async (i: Incident, status: IncidentStatus) => {
    const code = incidentCode(i.seq);
    let note = '';
    if (status === 'resolved') {
      const typed = await dialogs.prompt({
        title: `Xác nhận đã xử lý xong ${code}?`, label: 'Ghi chú cách khắc phục', defaultValue: '', confirmLabel: 'Đã xử lý xong', cancelLabel: 'Hủy',
        text: 'Để trống sẽ ghi "Đã kiểm tra và xử lý thành công."',
      });
      if (typed === null) return;
      note = typed.trim();
    }
    const success = status === 'resolved' ? `Sự cố ${code} đã xử lý xong` : `Sự cố ${code}: ${INCIDENT_STATUS[status].label}`;
    await run('live.setIncidentStatus', { eventId: event.id, id: i.id, version: i.version, status, note }, { success });
  };

  const menu = (i: Incident): RowMenuItem[] => [
    ...(i.status === 'open' ? [{ id: 'resolve', label: 'Đánh dấu đã xử lý xong', icon: 'check' as const, onSelect: () => void move(i, 'resolved') }] : []),
    ...(i.status === 'resolved' ? [{ id: 'reopen', label: 'Mở lại sự cố', icon: 'undo' as const, onSelect: () => void move(i, 'open') }] : []),
    { id: 'edit', label: 'Sửa nội dung', icon: 'pencil', onSelect: () => setEditing(i) },
  ];

  /** "Báo lúc 08:12, 25 phút trước" while open; "xử lý trong 18 phút" once resolved. */
  const timing = (i: Incident) => i.resolvedAt
    ? `Báo lúc ${formatAt(i.reportedAt, now)} • xử lý trong ${formatElapsed(i.reportedAt, i.resolvedAt)}`
    : `Báo lúc ${formatAt(i.reportedAt, now)} • ${formatElapsed(i.reportedAt, now)} trước`;

  const columns: Column<Incident>[] = [
    {
      id: 'what', header: 'Sự cố', width: 'minmax(14rem, 2fr)',
      cell: (i) => (
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-sm font-semibold text-ink">{incidentCode(i.seq)}</span>
            <StatusBadge registry={URGENCY} value={i.urgency} size="sm" />
            <span className="md:hidden"><StatusBadge registry={INCIDENT_STATUS} value={i.status} size="sm" /></span>
          </div>
          <p className="font-semibold break-words text-ink">{i.description}</p>
          <p className="flex items-center gap-1 text-xs break-words text-ink-muted"><Icon name="map-pin" size={12} />{i.location}</p>
          {i.resolutionNote && <p className="flex items-start gap-1 text-xs break-words text-ink-2"><Icon name="list-check" size={12} />{i.resolutionNote}</p>}
          <p className="text-xs text-ink-muted md:hidden">Phụ trách: {i.assignee || 'Chưa phân công'} • {timing(i)}</p>
        </div>
      ),
    },
    { id: 'assignee', header: 'Phụ trách', hideOnMobile: true, width: 'minmax(8rem, 1fr)', cell: (i) => (i.assignee ? <span className="text-sm break-words text-ink-2">{i.assignee}</span> : <span className="text-sm text-ink-muted">Chưa phân công</span>) },
    {
      id: 'time', header: 'Thời gian', hideOnMobile: true, width: '10rem', sortValue: (i) => i.reportedAt,
      cell: (i) => (
        <div className="text-sm">
          <p className="text-ink-2">Báo lúc {formatAt(i.reportedAt, now)}</p>
          <p className="text-xs text-ink-muted">{i.resolvedAt ? `Xử lý trong ${formatElapsed(i.reportedAt, i.resolvedAt)}` : `${formatElapsed(i.reportedAt, now)} trước`}</p>
        </div>
      ),
    },
    { id: 'status', header: 'Trạng thái', hideOnMobile: true, width: '8.5rem', cell: (i) => <StatusBadge registry={INCIDENT_STATUS} value={i.status} size="sm" /> },
    ...(can.manage
      ? [{
          id: 'action', header: 'Thao tác', align: 'right' as const, width: '12rem',
          cell: (i: Incident) => {
            const next = nextIncidentStep(i.status);
            return (
              <div className="flex items-center justify-end gap-1">
                {next && <Button variant="secondary" icon={next.status === 'resolved' ? 'check' : 'arrow-right'} onClick={() => void move(i, next.status)}>{next.label}</Button>}
                <RowMenu label={`Thao tác với sự cố ${incidentCode(i.seq)}`} items={menu(i)} />
              </div>
            );
          },
        }]
      : []),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-2">
          {open.length > 0
            ? <><span className="font-semibold tabular-nums text-ink">{open.length}</span> sự cố đang mở{urgent > 0 && <> • <span className="font-semibold text-danger-ink">{urgent} khẩn cấp</span></>} • {incidents.length - open.length} đã xử lý xong</>
            : incidents.length > 0 ? `Không có sự cố đang mở • ${incidents.length} đã xử lý xong` : 'Chưa ghi nhận sự cố nào'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <LiveStatus connected={connected} />
          {allowed.manage && <Button icon="plus" disabled={!online} onClick={onReport}>Báo sự cố</Button>}
        </div>
      </div>
      <DataTable
        rows={sortIncidents(incidents)}
        columns={columns}
        rowKey={(i) => i.id}
        rowTone={(i) => (i.status === 'resolved' ? null : i.urgency === 'high' ? 'rose' : null)}
        empty={{
          icon: 'circle-check', title: 'Chưa có sự cố',
          text: allowed.manage ? 'Chưa ghi nhận sự cố nào. Bấm "Báo sự cố" khi có vấn đề cần xử lý tại hiện trường.' : 'Chưa ghi nhận sự cố nào.',
        }}
      />
      {editing && <IncidentDialog eventId={event.id} incident={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

const URGENCY_OPTIONS = URGENCY_VALUES.map((u) => ({ value: u, label: URGENCY[u].label }));

/** Report a new incident or edit one. The assignee starts empty: nobody is assigned by default (BUG-27). */
export function IncidentDialog({ eventId, incident, onClose }: { eventId: EventId; incident: Incident | null; onClose: () => void }) {
  const run = useCommand();
  const toast = useToast();
  const [id] = useState(() => incident?.id ?? newId<'Incident'>());
  const form = useZodForm(incidentFields, {
    defaultValues: incident
      ? { location: incident.location, urgency: incident.urgency, description: incident.description, assignee: incident.assignee }
      : { location: INCIDENT_LOCATIONS[0], urgency: 'medium', description: '', assignee: '' },
  });
  const locations = incident && !INCIDENT_LOCATIONS.includes(incident.location) ? [incident.location, ...INCIDENT_LOCATIONS] : INCIDENT_LOCATIONS;
  const submit = async (draft: IncidentDraft) => {
    const done = incident
      ? await run('live.updateIncident', { eventId, id, version: incident.version, draft }, { success: `Đã cập nhật sự cố ${incidentCode(incident.seq)}` })
      : await run('live.createIncident', { eventId, id, draft });
    if (!done) return;
    // The code is the server's sequence, known only once the report is saved. Nothing is sent to anyone: say only what happened.
    if (!incident) toast.success(`Đã ghi nhận sự cố ${incidentCode(done.seq)}`);
    onClose();
  };
  return (
    <Dialog open onClose={onClose} icon="siren" title={incident ? `Sửa sự cố ${incidentCode(incident.seq)}` : 'Báo sự cố'} subtitle="Ghi vào sổ sự cố của sự kiện" dirty={form.formState.isDirty}>
      <Form form={form} onSubmit={submit} className="grid gap-4">
        <FormField label="Vị trí xảy ra sự cố" name="location" required>
          <Select name="location" options={locations.map((l) => ({ value: l, label: l }))} />
        </FormField>
        <FormField label="Mức độ nghiêm trọng" name="urgency" required>
          <Select name="urgency" options={URGENCY_OPTIONS} />
        </FormField>
        <FormField label="Nội dung sự cố" name="description" required>
          <Textarea name="description" rows={3} placeholder="Mô tả cụ thể sự cố: mất mic, màn hình LED lỗi, khách VIP phát sinh ngoài danh sách, trùng ghế ngồi..." />
        </FormField>
        <FormField label="Cán bộ phụ trách" name="assignee" hint="Để trống nếu chưa phân công.">
          <TextInput name="assignee" placeholder="Ghi rõ họ tên cán bộ hoặc tổ phụ trách" />
        </FormField>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="check" loading={form.formState.isSubmitting}>{incident ? 'Lưu thay đổi' : 'Ghi nhận sự cố'}</Button>
        </div>
      </Form>
    </Dialog>
  );
}
