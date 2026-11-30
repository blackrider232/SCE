'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Alert, Badge, Button, Checkbox, DateInput, EmptyState, FilterBar, Icon, IconButton, MenuButton, ProgressBar, RowMenu, StatStrip, cn, downloadXlsx, useDialogs, xlsxSheet,
  type RowMenuItem,
} from '@/components/ui';
import { newId, type EventId, type IsoDate, type UserId } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { fileDateStamp, formatVNDate } from '@/core/dates';
import { resolveNasAssetUrl } from '@/core/nas/connector';
import { formatVnd } from '@/core/text';
import { DEPARTMENTS, type DepartmentName } from '@/core/vocab';
import type { BidPackage, BidStep, BiddingData, EventSummaryRef, Mission, MissionId, PackageId, StepId } from '../contract';
import { boardFigures, buildBoard, filterBoard, ownerNames, savingOf, type BoardFilter, type MissionView, type PackageView, type Quick, type Shelf } from '../domain/board';
import { stepHasCompletedPdf } from '../domain/docx-fill';
import { PACKAGE_STATE, dueText, stepState } from '../domain/schedule';
import {
  ActivityDialog, CompleteStepDialog, DayNorm, LinksDialog, MissionDialog, NoteDialog, PackageCreateDialog, PackageEditDialog, StepEditDialog, SubTasksDialog, TemplateFormDialog, type Officer,
} from './dialogs';

export interface BiddingPerms {
  manageAll: boolean;
  work: boolean;
  canManageTemplates?: boolean;
  readActivity: boolean;
  departmentScope: DepartmentName | null;
  ownerScope: string | null;
}
export interface BiddingBoardProps {
  data: BiddingData;
  today: IsoDate;
  me: { id: UserId; name: string };
  perms: BiddingPerms;
  officers: ReadonlyArray<Officer>;
  initialEventId?: EventId | null;
  initialPackageId?: PackageId | null;
}

type Open =
  | { kind: 'mission'; mission: Mission | null }
  | { kind: 'package-new'; missionId: MissionId }
  | { kind: 'package-edit' | 'note' | 'activity'; pkg: BidPackage }
  | { kind: 'step-edit' | 'links'; step: BidStep }
  | { kind: 'complete-pdf'; step: BidStep; pkg: BidPackage }
  | { kind: 'template'; step: BidStep; pkg: BidPackage; mission: Mission }
  | { kind: 'subtasks'; step: BidStep; canEdit: boolean; canComplete: boolean };

type ViewMode = 'collapse' | 'missions' | 'all';

const money = (v: number | null) => (v === null ? '—' : formatVnd(v as never));

/**
 * "Nhiệm vụ & gói thầu": missions as collapsible panels (opened when one of their packages is late), packages as rows
 * with their state, progress and current step, each opening onto its details and the steps of its process.
 */
export function BiddingBoard({ data, today, me, perms, officers, initialEventId = null, initialPackageId = null }: BiddingBoardProps) {
  const run = useCommand();
  const dialogs = useDialogs();
  const initialPkg = initialPackageId ? data.packages.find((p) => p.id === initialPackageId) : undefined;
  const [filter, setFilter] = useState<BoardFilter>({ q: '', department: '', owner: '', shelf: 'active', quick: 'all', fromDate: '', toDate: '' });
  const [openMissions, setOpenMissions] = useState<ReadonlySet<string> | null>(
    () => (initialPkg ? new Set([initialPkg.missionId]) : null),
  );
  const [openPkgs, setOpenPkgs] = useState<ReadonlySet<string>>(
    () => (initialPackageId ? new Set([initialPackageId]) : new Set()),
  );
  const [linkedEventContextId, setLinkedEventContextId] = useState<EventId | null>(initialEventId ?? null);
  const [viewMode, setViewMode] = useState<ViewMode | null>(null);
  const [open, setOpen] = useState<Open | null>(null);

  const board = useMemo(() => buildBoard(data, today), [data, today]);
  const eventMap = useMemo(() => new Map<string, EventSummaryRef>((data.events ?? []).map((e) => [e.id, e])), [data.events]);
  const ctxEvent = linkedEventContextId ? (eventMap.get(linkedEventContextId) ?? null) : null;
  const scopedFilter = useMemo(() => ({
    ...filter,
    department: perms.departmentScope ?? filter.department,
    owner: perms.ownerScope ?? filter.owner,
  }), [filter, perms.departmentScope, perms.ownerScope]);
  const shown = useMemo(() => filterBoard(board, scopedFilter), [board, scopedFilter]);
  const figures = useMemo(() => boardFigures(board, scopedFilter), [board, scopedFilter]);
  const owners = useMemo(() => ownerNames(data), [data]);
  const searching = scopedFilter.q !== '' || scopedFilter.owner !== '' || scopedFilter.department !== '' || scopedFilter.quick !== 'all' || Boolean(scopedFilter.fromDate) || Boolean(scopedFilter.toDate);
  // Late missions open by default, and every match opens while searching; a click then takes over.
  const missionOpen = (m: MissionView) => (openMissions ? openMissions.has(m.mission.id) : searching || m.overdue > 0);
  const canEdit = (row: { ownerUserId: UserId | null; department: string | null }) =>
    perms.manageAll || (perms.work && row.ownerUserId === me.id);
  const set = (patch: Partial<BoardFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const quick = (q: Quick) => set({ quick: filter.quick === q ? 'all' : q });
  const toggleSet = (s: ReadonlySet<string>, id: string) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };
  const toggleMission = (m: MissionView) => {
    setViewMode(null);
    setOpenMissions((s) => toggleSet(s ?? new Set(shown.filter(missionOpen).map((x) => x.mission.id)), m.mission.id));
  };
  const applyViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    if (mode === 'collapse') {
      setOpenMissions(new Set());
      setOpenPkgs(new Set());
    } else if (mode === 'missions') {
      setOpenMissions(new Set(shown.map((m) => m.mission.id)));
      setOpenPkgs(new Set());
    } else {
      setOpenMissions(new Set(shown.map((m) => m.mission.id)));
      setOpenPkgs(new Set(shown.flatMap((m) => m.packages.map((p) => p.pkg.id))));
    }
  };

  const exportXlsx = () => {
    const rows = shown.flatMap((m) => m.packages.flatMap((v) => v.steps.map((s, i) => ({ m, v, s, i }))));
    void downloadXlsx(`Quan_ly_dau_thau_${fileDateStamp()}.xlsx`, [
      xlsxSheet<(typeof rows)[number]>({
        name: 'Tiến độ đấu thầu',
        title: { lines: ['BÁO CÁO TIẾN ĐỘ CÔNG TÁC ĐẤU THẦU', `Tính đến ngày ${formatVNDate(today)}`] },
        columns: [
          { header: 'Nhiệm vụ', width: 30, value: (r) => r.m.mission.name },
          { header: 'Gói thầu, nhiệm vụ cụ thể', width: 34, value: (r) => r.v.pkg.name },
          { header: 'Hình thức LCNT', width: 28, value: (r) => r.v.pkg.biddingMethod || '—' },
          { header: 'Loại hợp đồng', width: 16, value: (r) => r.v.pkg.contractType || 'Trọn gói' },
          { header: 'Phụ trách', width: 20, value: (r) => r.v.pkg.ownerName },
          { header: 'Trạng thái gói', width: 16, value: (r) => PACKAGE_STATE[r.v.progress.state].label },
          { header: 'Dự toán', width: 16, value: (r) => r.v.pkg.budget },
          { header: 'Giá trúng', width: 16, value: (r) => r.v.pkg.winningBid },
          { header: 'Nhà thầu', width: 22, value: (r) => r.v.pkg.contractor },
          { header: 'STT bước', width: 8, value: (r) => r.i + 1 },
          { header: 'Công việc', width: 44, value: (r) => r.s.name },
          { header: 'Hạn chót', width: 12, value: (r) => formatVNDate(r.s.deadline) },
          { header: 'Hoàn thành', width: 18, value: (r) => (r.s.completed ? `Xong (${r.s.completedByName})` : stepState(r.s, today) === 'overdue' ? 'Trễ hạn' : 'Chưa xong') },
          { header: 'Ghi chú gói thầu', width: 36, value: (r) => (r.i === 0 ? r.v.pkg.note : '') },
        ],
        rows,
        freezeHeader: true,
        autoFilter: true,
      }),
    ]);
  };

  const confirm = (title: string, text: string, label = 'Xóa', tone: 'danger' | 'primary' = 'danger') => dialogs.confirm({ title, text, confirmLabel: label, tone });

  const hasDateFilter = Boolean(filter.fromDate || filter.toDate);
  const dateLabel = hasDateFilter
    ? `${filter.fromDate ? formatVNDate(filter.fromDate) : '...'} – ${filter.toDate ? formatVNDate(filter.toDate) : '...'}`
    : 'Lọc ngày';

  return (
    <div className="space-y-2.5">
      <StatStrip
        compact
        label="Số liệu đấu thầu"
        items={[
          { id: 'missions', label: 'Nhiệm vụ', value: figures.missions, active: filter.quick === 'all', onClick: () => set({ quick: 'all' }) },
          { id: 'doing', label: 'Đang làm', value: figures.doing, tone: 'blue', active: filter.quick === 'doing', onClick: () => quick('doing') },
          { id: 'overdue', label: 'Chậm tiến độ', value: figures.overdue, tone: 'red', active: filter.quick === 'overdue', caption: figures.overdue > 0 ? 'Có bước quá hạn chót' : 'Không có', onClick: () => quick('overdue') },
          { id: 'done', label: 'Đã xong', value: figures.done, tone: 'emerald', active: filter.quick === 'done', onClick: () => quick('done') },
        ]}
        trailing={
          <>
            <MenuButton label="Xuất" icon="download" items={[
              { id: 'xlsx', label: 'Excel theo bộ lọc hiện tại', icon: 'file-spreadsheet', onSelect: exportXlsx },
              { id: 'print', label: 'In báo cáo tình hình đấu thầu', icon: 'printer', href: '/bidding/print' },
            ]} />
            {perms.work && <Button icon="plus" onClick={() => setOpen({ kind: 'mission', mission: null })}>Tạo nhiệm vụ</Button>}
          </>
        }
      />
      {ctxEvent && (
        <Alert tone="info" title={`Đang liên kết với sự kiện: ${ctxEvent.name}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Khi bấm <strong>&ldquo;Thêm gói thầu&rdquo;</strong>, sự kiện này sẽ được chọn sẵn để tự động đồng bộ tiến độ sang mục Kế hoạch sự kiện.
            </span>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon="arrow-left" href={`/events/${ctxEvent.id}/plan`}>
                Quay lại Kế hoạch sự kiện
              </Button>
              <Button variant="ghost" onClick={() => setLinkedEventContextId(null)}>
                Bỏ chọn sẵn
              </Button>
            </div>
          </div>
        </Alert>
      )}
      <FilterBar
        compact
        search={{ value: filter.q, onChange: (q) => set({ q }), placeholder: 'Tìm nhiệm vụ, gói thầu, nhà thầu, ghi chú...' }}
        filters={[
          ...(perms.departmentScope === null ? [{ id: 'dept', label: 'Phòng', value: scopedFilter.department, onChange: (department: string) => set({ department }), options: [{ value: '', label: 'Tất cả phòng' }, ...DEPARTMENTS.filter((d) => d.canChairEvents).map((d) => ({ value: d.name, label: d.shortName }))] }] : []),
          ...(perms.ownerScope === null ? [{ id: 'owner', label: 'Chuyên viên', value: scopedFilter.owner, onChange: (owner: string) => set({ owner }), options: [{ value: '', label: 'Chuyên viên: Tất cả' }, ...owners.map((o) => ({ value: o, label: o }))] }] : []),
          { id: 'shelf', label: 'Hồ sơ', value: filter.shelf, onChange: (s) => set({ shelf: s as Shelf }), options: [{ value: 'active', label: 'Đang chạy' }, { value: 'archived', label: 'Lưu trữ' }, { value: 'all', label: 'Tất cả' }] },
        ]}
        trailing={
          <>
            <DateFilterPopover fromDate={filter.fromDate ?? ''} toDate={filter.toDate ?? ''} label={dateLabel} active={hasDateFilter} onChange={set} />
            <div role="group" aria-label="Chế độ hiển thị cây công việc" className="inline-flex h-9 items-center rounded-control border border-control-border bg-surface p-0.5">
              <IconButton icon="chevron-right" label="Thu gọn tất cả" pressed={viewMode === 'collapse'} onClick={() => applyViewMode('collapse')} />
              <IconButton icon="layers" label="Mở rộng nhiệm vụ" pressed={viewMode === 'missions'} onClick={() => applyViewMode('missions')} />
              <IconButton icon="chevron-down" label="Mở rộng toàn bộ chi tiết" pressed={viewMode === 'all'} onClick={() => applyViewMode('all')} />
            </div>
          </>
        }
      />

      {shown.length === 0 ? (
        <div className="rounded-card border border-line bg-surface">
          {data.missions.length === 0
            ? <EmptyState icon="briefcase" title="Chưa có nhiệm vụ đấu thầu" text={perms.work ? 'Tạo nhiệm vụ rồi thêm các gói thầu theo quy trình mẫu.' : 'Chưa có nhiệm vụ trong phạm vi được xem.'} action={perms.work ? <Button icon="plus" onClick={() => setOpen({ kind: 'mission', mission: null })}>Tạo nhiệm vụ</Button> : undefined} />
            : <EmptyState icon="search" title="Không có gói thầu phù hợp" text="Thử từ khóa khác hoặc bỏ bớt bộ lọc." />}
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((m) => (
            <section key={m.mission.id} aria-label={m.mission.name} className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
              <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <button type="button" onClick={() => toggleMission(m)} aria-expanded={missionOpen(m)} className="flex min-w-0 flex-1 basis-80 items-start gap-2 text-left max-sm:basis-0">
                  <Icon name="chevron-right" size={18} className={cn('mt-0.5 shrink-0 text-ink-muted transition-transform', missionOpen(m) && 'rotate-90')} />
                  <span className="min-w-0">
                    <span className={cn('block text-md font-semibold', m.mission.completed ? 'text-ink-muted' : 'text-ink')}>{m.mission.name}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-4 text-xs text-ink-muted">
                      <span>Hạn {formatVNDate(m.mission.deadline)}{!m.mission.completed && ` · ${dueText(m.mission.deadline, today).toLowerCase()}`}</span>
                      <span>{m.mission.ownerName}{m.mission.department && ` · ${m.mission.department}`}</span>
                      <span>{m.packages.length} gói thầu</span>
                    </span>
                  </span>
                </button>
                <div className="ml-auto flex items-center gap-2 max-sm:order-2 max-sm:w-full max-sm:pl-6">
                  <span className="shrink-0 whitespace-nowrap">{m.mission.completed ? <Badge tone="emerald" icon="check">Đã chốt</Badge> : m.overdue > 0 ? <Badge tone="red" icon="alert-triangle" pulse>{m.overdue} gói chậm tiến độ</Badge> : null}</span>
                  {perms.work && <Button variant="ghost" icon="plus" onClick={() => setOpen({ kind: 'package-new', missionId: m.mission.id })}>Thêm gói thầu</Button>}
                </div>
                {canEdit(m.mission) && (
                  <div className="max-sm:order-1"><RowMenu label={`Thao tác với nhiệm vụ ${m.mission.name}`} items={[
                    { id: 'edit', label: 'Sửa nhiệm vụ', icon: 'pencil', onSelect: () => setOpen({ kind: 'mission', mission: m.mission }) },
                    { id: 'done', label: m.mission.completed ? 'Mở lại nhiệm vụ' : 'Chốt hoàn thành nhiệm vụ', icon: 'check', onSelect: () => void run('bidding.missions.setCompleted', { id: m.mission.id, version: m.mission.version, completed: !m.mission.completed }, { success: m.mission.completed ? 'Đã mở lại nhiệm vụ' : 'Đã chốt nhiệm vụ' }) },
                    { id: 'delete', label: 'Xóa nhiệm vụ', icon: 'trash', tone: 'danger', onSelect: async () => { if (await confirm('Xóa nhiệm vụ?', `"${m.mission.name}" cùng toàn bộ gói thầu và các bước bên trong sẽ bị xóa. Không hoàn tác được.`)) await run('bidding.missions.delete', { id: m.mission.id, version: m.mission.version }, { success: 'Đã xóa nhiệm vụ' }); } },
                  ]} /></div>
                )}
              </header>
              {missionOpen(m) && (
                m.packages.length === 0
                  ? <p className="border-t border-line px-4 py-5 text-sm text-ink-muted">Chưa có gói thầu nào.</p>
                  : <ul className="divide-y divide-line border-t border-line">
                      {m.packages.map((v, i) => (
                        <PackageRow
                          key={v.pkg.id}
                          index={i + 1}
                          mission={m.mission}
                          view={v}
                          linkedEvent={v.pkg.eventId ? (eventMap.get(v.pkg.eventId) ?? null) : null}
                          today={today}
                          canEdit={canEdit(v.pkg)}
                          readActivity={perms.readActivity}
                          open={openPkgs.has(v.pkg.id)}
                          onToggle={() => { setViewMode(null); setOpenPkgs((s) => toggleSet(s, v.pkg.id)); }}
                          onOpen={setOpen}
                          confirm={confirm}
                        />
                      ))}
                    </ul>
              )}
            </section>
          ))}
        </div>
      )}

      {open?.kind === 'mission' && <MissionDialog mission={open.mission} onClose={() => setOpen(null)} />}
      {open?.kind === 'package-new' && <PackageCreateDialog missionId={open.missionId} processes={data.processes} officers={officers} events={data.events} defaultEventId={linkedEventContextId} me={me} today={today} onClose={() => setOpen(null)} />}
      {open?.kind === 'package-edit' && <PackageEditDialog pkg={open.pkg} officers={officers} events={data.events} onClose={() => setOpen(null)} />}
      {open?.kind === 'note' && <NoteDialog pkg={open.pkg} onClose={() => setOpen(null)} />}
      {open?.kind === 'activity' && <ActivityDialog pkg={open.pkg} onClose={() => setOpen(null)} />}
      {open?.kind === 'step-edit' && <StepEditDialog step={open.step} onClose={() => setOpen(null)} />}
      {open?.kind === 'links' && <LinksDialog step={open.step} onClose={() => setOpen(null)} />}
      {open?.kind === 'complete-pdf' && <CompleteStepDialog step={open.step} pkg={open.pkg} onClose={() => setOpen(null)} />}
      {open?.kind === 'template' && (
        <TemplateFormDialog
          step={open.step}
          pkg={open.pkg}
          mission={open.mission}
          eventName={open.pkg.eventId ? (eventMap.get(open.pkg.eventId)?.name ?? null) : null}
          canManageTemplates={perms.canManageTemplates ?? perms.manageAll}
          today={today}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'subtasks' && <SubTasksDialog step={open.step} canEdit={open.canEdit} canComplete={open.canComplete} onClose={() => setOpen(null)} />}
    </div>
  );
}

function PackageRow({
  index,
  mission,
  view,
  linkedEvent,
  today,
  canEdit,
  readActivity,
  open,
  onToggle,
  onOpen,
  confirm,
}: {
  index: number;
  mission: Mission;
  view: PackageView;
  linkedEvent: EventSummaryRef | null;
  today: IsoDate;
  canEdit: boolean;
  readActivity: boolean;
  open: boolean;
  onToggle: () => void;
  onOpen: (o: Open) => void;
  confirm: (title: string, text: string, label?: string, tone?: 'danger' | 'primary') => Promise<boolean>;
}) {
  const run = useCommand();
  const { pkg, steps, progress } = view;
  const [reorder, setReorder] = useState(false);
  const st = PACKAGE_STATE[progress.state];
  const saving = savingOf(pkg);
  const current = progress.current;
  const menu: RowMenuItem[] = canEdit ? [
    { id: 'edit', label: 'Sửa thông tin', icon: 'pencil', onSelect: () => onOpen({ kind: 'package-edit', pkg }) },
    { id: 'note', label: pkg.note ? 'Sửa ghi chú' : 'Thêm ghi chú', icon: 'file-text', onSelect: () => onOpen({ kind: 'note', pkg }) },
    { id: 'add', label: 'Thêm bước phát sinh', icon: 'plus', onSelect: () => void run('bidding.steps.add', { id: newId<'BidStep'>() as StepId, packageId: pkg.id }, { success: 'Đã thêm bước' }) },
    { id: 'reorder', label: reorder ? 'Xong đổi thứ tự' : 'Đổi thứ tự bước', icon: 'arrow-left-right', onSelect: () => { setReorder((r) => !r); if (!open) onToggle(); } },
    { id: 'complete', label: pkg.completed ? 'Hủy chốt hoàn thành' : 'Chốt hoàn thành', icon: 'check', onSelect: () => void run('bidding.packages.setCompleted', { id: pkg.id, version: pkg.version, completed: !pkg.completed }, { success: pkg.completed ? 'Đã hủy chốt' : 'Đã chốt hoàn thành gói thầu' }) },
    { id: 'archive', label: pkg.archived ? 'Khôi phục từ lưu trữ' : 'Lưu trữ', icon: 'folder-open', onSelect: () => void run('bidding.packages.setArchived', { id: pkg.id, version: pkg.version, archived: !pkg.archived }, { success: pkg.archived ? 'Đã khôi phục gói thầu' : 'Đã lưu trữ gói thầu' }) },
    ...(readActivity ? [{ id: 'activity', label: 'Nhật ký', icon: 'clock' as const, onSelect: () => onOpen({ kind: 'activity', pkg }) }] : []),
    { id: 'delete', label: 'Xóa gói thầu', icon: 'trash', tone: 'danger', onSelect: async () => { if (await confirm('Xóa gói thầu?', `"${pkg.name}" cùng các bước và tài liệu đính kèm sẽ bị xóa. Không hoàn tác được.`)) await run('bidding.packages.delete', { id: pkg.id, version: pkg.version }, { success: 'Đã xóa gói thầu' }); } },
  ] : readActivity ? [{ id: 'activity', label: 'Nhật ký', icon: 'clock', onSelect: () => onOpen({ kind: 'activity', pkg }) }] : [];

  return (
    <li className={cn(progress.state === 'overdue' && 'border-l-3 border-l-(--tone-solid)')} data-tone={progress.state === 'overdue' ? 'red' : undefined}>
      <div className="flex items-start gap-3 px-4 py-3">
        <button type="button" onClick={onToggle} aria-expanded={open} aria-label={`${open ? 'Thu gọn' : 'Mở'} gói thầu ${pkg.name}`} className="-ml-1 mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-surface-3 hover:text-ink">
          <Icon name="chevron-right" size={16} className={cn('transition-transform', open && 'rotate-90')} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <button type="button" onClick={onToggle} className="text-left text-sm font-medium text-ink hover:text-link">
              <span className="text-xs font-normal tabular-nums text-ink-muted">{index}. </span>{pkg.name}
            </button>
            <span className="sm:hidden"><Badge tone={st.tone}>{st.label}</Badge></span>
            {pkg.note && <Badge tone="amber" icon="file-text">Có ghi chú</Badge>}
            {linkedEvent && (
              <Link href={`/events/${linkedEvent.id}/plan`} className="inline-flex items-center gap-1 rounded-badge border border-line bg-surface-2 px-2 py-0.5 text-xs text-link hover:bg-selected">
                <Icon name="calendar" size={12} />Sự kiện: {linkedEvent.name}
              </Link>
            )}
          </div>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-ink-muted">
            <span>{pkg.processTitle}</span>
            <span className="inline-flex items-center gap-1"><Icon name="user" size={12} />{pkg.ownerName}</span>
            {current && progress.state !== 'done' && progress.state !== 'archived' && <span>Đang ở: {current.name} · hạn {formatVNDate(current.deadline)} ({dueText(current.deadline, today).toLowerCase()})</span>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <div className="flex w-36 items-center gap-2 max-md:hidden">
            <div className="flex-1"><ProgressBar value={progress.done} max={progress.total} label={`Tiến độ ${pkg.name}`} compact tone={progress.state === 'done' ? 'emerald' : progress.state === 'overdue' ? 'red' : 'blue'} /></div>
            <span className="text-xs tabular-nums text-ink-muted">{progress.done}/{progress.total}</span>
          </div>
          <span className="max-sm:hidden"><Badge tone={st.tone} pulse={progress.state === 'overdue'}>{st.label}</Badge></span>
          {menu.length > 0 && <RowMenu label={`Thao tác với gói thầu ${pkg.name}`} items={menu} />}
        </div>
      </div>

      {open && (
        <div className="space-y-4 border-t border-line bg-surface-2 px-4 py-4 md:pl-13">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm lg:grid-cols-4">
            {([
              ['Quy trình', pkg.processTitle],
              ['Hình thức LCNT', pkg.biddingMethod || '—'],
              ['Loại hợp đồng', pkg.contractType || 'Trọn gói'],
              ['Ngày bắt đầu', formatVNDate(pkg.startDate)],
              ['Chuyên viên phụ trách', `${pkg.ownerName}${pkg.department ? ` · ${pkg.department}` : ''}`],
              ['Ký hợp đồng', pkg.contractDate ? formatVNDate(pkg.contractDate) : '—'],
              ['Giá dự toán', money(pkg.budget)],
              ['Giá trúng thầu', money(pkg.winningBid)],
              ['Tiết kiệm', saving ? `${money(saving.amount)} (${saving.percent.toLocaleString('vi-VN')}%)` : '—'],
              ['Nhà thầu', pkg.contractor || '—'],
            ] as const).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-ink-muted">{k}</dt><dd className={cn('mt-0.5 text-ink', k === 'Tiết kiệm' && saving && saving.amount < 0 && 'text-danger-ink')}>{v}</dd></div>
            ))}
          </dl>
          {pkg.note && (
            <div data-tone="amber" className="flex items-start gap-3 rounded-control border border-(--tone-bd) bg-(--tone-bg) px-3 py-2.5 text-sm text-(--tone-fg)">
              <Icon name="file-text" size={16} className="mt-0.5 shrink-0" />
              <p className="min-w-0 flex-1 whitespace-pre-line">{pkg.note}</p>
              {canEdit && <Button variant="ghost" icon="pencil" onClick={() => onOpen({ kind: 'note', pkg })}>Sửa</Button>}
            </div>
          )}
          <div className="overflow-hidden rounded-card border border-line bg-surface">
            <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
              <h3 className="text-xs font-medium text-ink-muted">Các bước quy trình ({progress.done}/{progress.total} xong)</h3>
              {reorder && <Button variant="secondary" icon="check" onClick={() => setReorder(false)}>Xong đổi thứ tự</Button>}
            </div>
            <ol className="divide-y divide-line">
              {steps.map((s, i) => (
                <StepRow
                  key={s.id}
                  index={i + 1}
                  mission={mission}
                  pkg={pkg}
                  step={s}
                  today={today}
                  canEdit={canEdit}
                  canComplete={steps.slice(0, i).every((previous) => previous.completed)}
                  reorder={reorder}
                  first={i === 0}
                  last={i === steps.length - 1}
                  onOpen={onOpen}
                  confirm={confirm}
                />
              ))}
            </ol>
          </div>
        </div>
      )}
    </li>
  );
}

function StepRow({
  index,
  mission,
  pkg,
  step,
  today,
  canEdit,
  canComplete,
  reorder,
  first,
  last,
  onOpen,
  confirm,
}: {
  index: number;
  mission: Mission;
  pkg: BidPackage;
  step: BidStep;
  today: IsoDate;
  canEdit: boolean;
  canComplete: boolean;
  reorder: boolean;
  first: boolean;
  last: boolean;
  onOpen: (o: Open) => void;
  confirm: (title: string, text: string, label?: string, tone?: 'danger' | 'primary') => Promise<boolean>;
}) {
  const run = useCommand();
  const state = stepState(step, today);
  const subDone = step.subTasks.filter((x) => x.done).length;
  const tone = state === 'overdue' ? 'red' : state === 'soon' ? 'amber' : state === 'done' ? 'emerald' : 'slate';

  const handleToggleCompleted = (completed: boolean) => {
    if (completed && step.templateForm !== null && !stepHasCompletedPdf(step)) {
      onOpen({ kind: 'complete-pdf', step, pkg });
      return;
    }
    void run('bidding.steps.setCompleted', { id: step.id, version: step.version, completed });
  };

  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2.5">
      <div className="flex min-w-0 flex-1 basis-72 gap-3">
        <span className="mt-2 w-6 shrink-0 text-right text-xs tabular-nums text-ink-muted">{index}</span>
        <div className="min-w-0 flex-1">
          {canEdit ? (
            <Checkbox
              name={`step-${step.id}`}
              label={step.name}
              checked={step.completed}
              dim
              disabled={!canComplete && !step.completed}
              description={step.completed ? `Hoàn thành bởi ${step.completedByName || '—'}` : undefined}
              onChange={handleToggleCompleted}
            />
          ) : (
            <p className={cn('py-1.5 text-sm font-medium', step.completed ? 'text-ink-muted' : 'text-ink')}>{step.name}</p>
          )}
          <div className="ml-7 flex flex-wrap items-center gap-1.5">
            {step.templateForm && (
              <button
                type="button"
                onClick={() => onOpen({ kind: 'template', step, pkg, mission })}
                className="inline-flex items-center gap-1 rounded-badge border border-line bg-surface-2 px-1.5 py-px text-xs text-link hover:bg-selected"
              >
                <Icon name="file-text" size={12} />Biểu mẫu: {step.templateForm.name}
              </button>
            )}
            {step.links.map((l) => (
              <a
                key={l.url}
                href={resolveNasAssetUrl(l.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-56 items-center gap-1 text-xs text-link hover:underline"
              >
                <Icon name="paperclip" size={12} className="shrink-0" /><span className="truncate">{l.name}</span><span className="sr-only">(mở tab mới)</span>
              </a>
            ))}
            {step.subTasks.length > 0 && (
              <button type="button" onClick={() => onOpen({ kind: 'subtasks', step, canEdit, canComplete })} className="text-xs text-ink-muted hover:text-link">Việc nhỏ {subDone}/{step.subTasks.length}</button>
            )}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 max-sm:w-full max-sm:pl-16">
        <DayNorm step={step} />
        <div className="w-32 text-right">
          <p className="text-sm tabular-nums text-ink">{formatVNDate(step.deadline)}</p>
          {!step.completed && <p data-tone={tone} className="text-xs text-(--tone-fg)">{dueText(step.deadline, today)}</p>}
        </div>
        {reorder ? (
          <>
            <IconButton icon="chevron-up" label={`Chuyển bước ${index} lên`} disabled={first} onClick={() => void run('bidding.steps.move', { id: step.id, direction: 'up' })} />
            <IconButton icon="chevron-down" label={`Chuyển bước ${index} xuống`} disabled={last} onClick={() => void run('bidding.steps.move', { id: step.id, direction: 'down' })} />
          </>
        ) : (
          <RowMenu label={`Thao tác với bước ${step.name}`} items={[
            ...(canEdit ? [
              { id: 'edit', label: 'Sửa tên, hạn chót', icon: 'calendar' as const, onSelect: () => onOpen({ kind: 'step-edit', step }) },
              { id: 'links', label: 'Tài liệu đính kèm', icon: 'paperclip' as const, onSelect: () => onOpen({ kind: 'links', step }) },
            ] : []),
            { id: 'subtasks', label: 'Việc nhỏ', icon: 'list-check', onSelect: () => onOpen({ kind: 'subtasks', step, canEdit, canComplete }) },
            { id: 'template', label: step.templateForm ? `Biểu mẫu: ${step.templateForm.name}` : 'Sao chép thông tin / Biểu mẫu', icon: 'file-text' as const, onSelect: () => onOpen({ kind: 'template', step, pkg, mission }) },
            ...(canEdit ? [{ id: 'delete', label: 'Xóa bước', icon: 'trash' as const, tone: 'danger' as const, onSelect: async () => { if (await confirm('Xóa bước?', `"${step.name}"`)) await run('bidding.steps.delete', { id: step.id, version: step.version }, { success: 'Đã xóa bước' }); } }] : []),
          ]} />
        )}
      </div>
    </li>
  );
}

function DateFilterPopover({ fromDate, toDate, label, active, onChange }: {
  fromDate: IsoDate | '';
  toDate: IsoDate | '';
  label: string;
  active: boolean;
  onChange: (patch: Partial<BoardFilter>) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Button
        type="button"
        variant={active ? 'secondary' : 'ghost'}
        icon="calendar"
        pressed={open || active}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
      </Button>
      {open && (
        <div id={panelId} role="region" aria-label="Lọc theo hạn chót bước" className="absolute right-0 top-full z-30 mt-1.5 w-80 rounded-card border border-line bg-surface p-3 shadow-pop">
          <p className="mb-2 text-xs font-semibold text-ink">Lọc theo hạn chót bước (dd/mm/yyyy)</p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="bid-filter-from" className="mb-1 block text-xs text-ink-muted">Từ ngày</label>
              <DateInput id="bid-filter-from" name="fromDate" value={fromDate} onChange={(next) => onChange({ fromDate: next })} />
            </div>
            <div>
              <label htmlFor="bid-filter-to" className="mb-1 block text-xs text-ink-muted">Đến ngày</label>
              <DateInput id="bid-filter-to" name="toDate" value={toDate} onChange={(next) => onChange({ toDate: next })} />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            {active
              ? <Button type="button" variant="ghost" onClick={() => onChange({ fromDate: '', toDate: '' })}>Xóa ngày</Button>
              : <span />}
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Đóng</Button>
          </div>
        </div>
      )}
    </div>
  );
}
