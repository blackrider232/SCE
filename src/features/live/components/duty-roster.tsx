'use client';

// "Ca trực" (m5 §1.4, §3.3): the four desks from one registry, each with its
// own short table, presence judged against the event opening minus the
// configured hours, and edit, delete and undo (BUG-13, BUG-18, BUG-25, BUG-26).

import { useState } from 'react';
import { Badge, Button, DataTable, Dialog, EmptyState, Form, FormField, Icon, RowMenu, Select, TextInput, useDialogs, useSettings, useZodForm, type Column } from '@/components/ui';
import { newId, type Instant } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { formatVNTime, todayVN } from '@/core/dates';
import { foldVi } from '@/core/text';
import type { DutyDesk, DutyStaff } from '../contract';
import { DUTY_DESKS, dutyStatus, type DutyState } from '../domain/duty';
import { DESK_VALUES, DUTY_DEPARTMENTS, dutyFields, type DutyDraft } from '../domain/schemas';
import type { LiveScreenData } from '../domain/screen';
import { LiveStatus } from './live-status';

const STATE_BADGE = (s: DutyState) =>
  s.kind === 'pending' ? <Badge tone="amber">Chờ điểm danh</Badge> : s.kind === 'on_time' ? <Badge tone="emerald" icon="circle-check">Đúng giờ</Badge> : <Badge tone="rose" icon="clock">Trễ {s.minutes} phút</Badge>;

/** The time alone only when it is today and the duty day; any other day carries its date, so a test mark-in days early never reads as on the day. */
function presenceAt(at: Instant, now: Instant, requiredAt: Instant): string {
  const day = todayVN(at);
  return day === todayVN(now) && day === todayVN(requiredAt) ? formatVNTime(at) : formatVNTime(at, { withDate: true });
}

export function DutyRoster({ data, connected }: { data: LiveScreenData; connected: boolean }) {
  const { staff, requiredAt, now, can, event } = data;
  const settings = useSettings();
  const run = useCommand();
  const dialogs = useDialogs();
  const [editing, setEditing] = useState<DutyStaff | 'new' | null>(null);
  const present = staff.filter((s) => s.checkedInAt).length;

  const mark = async (s: DutyStaff, value: boolean) => {
    if (!value) {
      const ok = await dialogs.confirm({ title: `Hủy điểm danh của ${s.name}?`, text: 'Giờ điểm danh hiện tại sẽ bị xóa. Hoàn tác sẽ điểm danh lại theo giờ lúc hoàn tác.', confirmLabel: 'Hủy điểm danh', tone: 'danger' });
      if (!ok) return;
    }
    await run('live.setDutyPresence', { eventId: event.id, id: s.id, version: s.version, present: value }, { success: value ? `Đã điểm danh ca trực: ${s.name}` : `Đã hủy điểm danh: ${s.name}` });
  };
  const remove = async (s: DutyStaff) => {
    const ok = await dialogs.confirm({ title: `Xóa phân công của ${s.name}?`, text: 'Có thể hoàn tác ngay sau khi xóa.', confirmLabel: 'Xóa phân công', tone: 'danger' });
    if (ok) await run('live.deleteDuty', { eventId: event.id, id: s.id, version: s.version }, { success: `Đã xóa phân công: ${s.name}` });
  };

  // One set of widths for the four desk tables, so their columns line up.
  const columns: Column<DutyStaff>[] = [
    {
      id: 'name', header: 'Cán bộ trực', sortValue: (s) => foldVi(s.name), width: 'minmax(12rem, 1.5fr)',
      cell: (s) => (
        <div className="min-w-0 space-y-0.5">
          <p className="font-semibold break-words text-ink">{s.name}</p>
          {s.roleLabel && <p className="text-xs break-words text-ink-muted">{s.roleLabel}</p>}
          <p className="text-xs text-ink-muted md:hidden">{s.department}{s.checkedInAt ? ` • điểm danh ${presenceAt(s.checkedInAt, now, requiredAt)}` : ''}</p>
          <span className="md:hidden">{STATE_BADGE(dutyStatus(s, requiredAt))}</span>
        </div>
      ),
    },
    { id: 'dept', header: 'Phòng ban', hideOnMobile: true, width: 'minmax(10rem, 1fr)', cell: (s) => <span className="text-sm break-words text-ink-2">{s.department}</span> },
    {
      id: 'arrived', header: 'Giờ điểm danh', hideOnMobile: true, width: '10.5rem', sortValue: (s) => s.checkedInAt ?? '~',
      cell: (s) => (s.checkedInAt ? <span className="inline-flex items-center gap-1 text-sm font-semibold whitespace-nowrap text-ink"><Icon name="clock" size={14} />{presenceAt(s.checkedInAt, now, requiredAt)}</span> : <span className="text-sm text-ink-muted">Chưa điểm danh</span>),
    },
    { id: 'state', header: 'Trạng thái', hideOnMobile: true, width: '9rem', cell: (s) => STATE_BADGE(dutyStatus(s, requiredAt)) },
    ...(can.manage
      ? [{
          id: 'action', header: 'Thao tác', align: 'right' as const, width: '10rem',
          cell: (s: DutyStaff) => (
            <div className="flex items-center justify-end gap-1">
              {!s.checkedInAt && <Button variant="secondary" icon="check" onClick={() => void mark(s, true)}>Điểm danh</Button>}
              <RowMenu label={`Thao tác với ${s.name}`} items={[
                { id: 'edit', label: 'Sửa phân công', icon: 'pencil', onSelect: () => setEditing(s) },
                { id: 'unmark', label: 'Hủy điểm danh', icon: 'undo', disabled: !s.checkedInAt, onSelect: () => void mark(s, false) },
                { id: 'delete', label: 'Xóa phân công', icon: 'trash', tone: 'danger', disabled: s.checkedInAt !== null, onSelect: () => void remove(s) },
              ]} />
            </div>
          ),
        }]
      : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-2">
          Đã điểm danh <span className="font-semibold tabular-nums text-ink">{present}/{staff.length}</span>
          <span aria-hidden="true"> • </span>
          Có mặt trước <span className="font-semibold text-ink">{formatVNTime(requiredAt, { withDate: true })}</span>
          <span className="text-ink-muted"> (trước giờ khai mạc {settings.fieldPresenceHours} giờ)</span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <LiveStatus connected={connected} />
          {can.manage && <Button icon="plus" onClick={() => setEditing('new')}>Phân công cán bộ trực</Button>}
        </div>
      </div>
      {staff.length === 0 ? (
        <div className="rounded-card border border-line bg-surface">
          <EmptyState
            icon="users" title="Chưa phân công cán bộ trực"
            text={can.manage ? 'Bấm "Phân công cán bộ trực" để thêm cán bộ cho 4 bàn trực.' : 'Cán bộ phụ trách sự kiện chưa phân công ca trực.'}
          />
        </div>
      ) : (
        DESK_VALUES.map((d) => <DeskGroup key={d} desk={d} staff={staff.filter((s) => s.desk === d)} columns={columns} />)
      )}
      {editing && <DutyDialog eventId={event.id} staff={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** One desk: its name and how many are in, then its staff; an unstaffed desk says so in one line. */
function DeskGroup({ desk, staff, columns }: { desk: DutyDesk; staff: ReadonlyArray<DutyStaff>; columns: ReadonlyArray<Column<DutyStaff>> }) {
  const here = staff.filter((s) => s.checkedInAt).length;
  const id = `live-desk-${desk}`;
  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0 text-ink-muted"><Icon name={DUTY_DESKS[desk].icon} size={16} /></span>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 id={id} className="min-w-0 text-sm font-semibold break-words text-ink">{DUTY_DESKS[desk].label}</h3>
          {staff.length > 0 && <Badge tone={here === staff.length ? 'emerald' : 'amber'}>{here}/{staff.length} có mặt</Badge>}
        </div>
      </div>
      {staff.length > 0
        ? <DataTable rows={staff} columns={columns} rowKey={(s) => s.id} empty={{ icon: 'users', title: 'Chưa phân công cán bộ' }} />
        : <p className="rounded-card border border-dashed border-line px-3 py-2.5 text-sm text-ink-muted">Chưa phân công cán bộ cho bàn này.</p>}
    </section>
  );
}

const DEPT_OPTIONS = DUTY_DEPARTMENTS.map((d) => ({ value: d, label: d }));
const DESK_OPTIONS = DESK_VALUES.map((d) => ({ value: String(d), label: DUTY_DESKS[d].label }));

function DutyDialog({ eventId, staff, onClose }: { eventId: LiveScreenData['event']['id']; staff: DutyStaff | null; onClose: () => void }) {
  const run = useCommand();
  const form = useZodForm(dutyFields, {
    defaultValues: staff
      ? { name: staff.name, department: staff.department, desk: String(staff.desk), roleLabel: staff.roleLabel }
      : { name: '', department: DUTY_DEPARTMENTS[0], desk: '1', roleLabel: '' },
  });
  const submit = async (draft: DutyDraft) => {
    const done = staff
      ? await run('live.updateDuty', { eventId, id: staff.id, version: staff.version, draft }, { success: 'Đã cập nhật phân công trực' })
      : await run('live.createDuty', { eventId, id: newId<'DutyStaff'>(), draft }, { success: 'Đã phân công cán bộ trực' });
    if (done) onClose();
  };
  return (
    <Dialog open onClose={onClose} icon="shield" title={staff ? 'Sửa phân công cán bộ trực' : 'Phân công cán bộ trực'} subtitle="Giờ có mặt tính từ giờ khai mạc trừ số giờ quy định" dirty={form.formState.isDirty}>
      <Form form={form} onSubmit={submit} className="grid gap-4">
        <FormField label="Họ và tên cán bộ SCE" name="name" required>
          <TextInput name="name" placeholder="Ví dụ: Nguyễn Văn Cường" autoComplete="off" />
        </FormField>
        <FormField label="Phòng ban công tác" name="department" required>
          <Select name="department" options={DEPT_OPTIONS} />
        </FormField>
        <FormField label="Vị trí / bàn trực phụ trách" name="desk" required>
          <Select name="desk" options={DESK_OPTIONS} />
        </FormField>
        <FormField label="Vai trò (nếu có)" name="roleLabel">
          <TextInput name="roleLabel" placeholder="Ví dụ: Trưởng bàn" />
        </FormField>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="check" loading={form.formState.isSubmitting}>Lưu phân công</Button>
        </div>
      </Form>
    </Dialog>
  );
}
