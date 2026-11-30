'use client';

// The plan as a dense task list: phase labels, collapsible group headers with
// "x/y xong" and the late count, one row per step (done checkbox, name,
// deadline, assignee, sub-task count, menu) and the step's requirement,
// sub-tasks, links and form folded into a row detail. Shared by the plan page
// and the dashboard's expanded event.

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Badge, Button, Checkbox, EmptyState, Icon, IconButton, ProgressBar, RowMenu, cn, type RowMenuItem } from '@/components/ui';
import { useCalendar } from '@/core/auth';
import type { EventId, GroupId } from '@/core/brand';
import { calendarDaysBetween, formatVNDate } from '@/core/dates';
import { formatVnd } from '@/core/text';
import type { EventLinkedBidPackage } from '@/features/bidding';
import { resolveTemplateKey, templateHref } from '@/features/templates';
import type { SceEvent, Step } from '../contract';
import { stepsByDeadline, type PlanGroup } from '../domain/dashboard';
import { bidStepMatches, groupProgress, isBiddingTaskGroup, shortDate, stepMatches, type StepFilter } from '../domain/plan-filter';
import { deadlineOf, deadlineStatus, offsetLabel, stepState, type DeadlineTone } from '../domain/schedule';
import { LinkBiddingMissionDialog } from './plan-bidding-section';
import { usePlan, type PlanScreenData } from './plan-context';

export interface Expansion {
  isOpen(id: string): boolean;
  toggle(id: string): void;
}

export const UNASSIGNED = 'Chưa phân công';

const PHASES = [
  { id: 'phase_prepare' as const, title: 'Giai đoạn I: Chuẩn bị trước sự kiện' },
  { id: 'phase_dday' as const, title: 'Giai đoạn II: Ngày diễn ra và sau sự kiện' },
];

const TONE_CLASS: Readonly<Record<DeadlineTone, string>> = {
  danger: 'font-medium text-danger-ink',
  warning: 'font-medium text-warning-ink',
  muted: 'text-ink-2',
  done: 'text-ink-muted',
};

/** The step's form in the template library by its title, or null while the key is unknown there or names a deleted template. */
function templateOf(key: string, eventId: EventId, catalog: PlanScreenData['templates']): { title: string; href: string } | null {
  const id = resolveTemplateKey(key, catalog);
  if (!id) return null;
  return { title: catalog.find((t) => t.id === id)?.title ?? 'Biểu mẫu', href: templateHref(id, eventId) };
}

/** The groups of one event; `groups` may already be narrowed by a search. */
export function PlanGroups({ event, groups, filter, expansion, bare }: {
  event: SceEvent;
  groups: ReadonlyArray<PlanGroup>;
  filter: StepFilter;
  expansion: Expansion;
  /** Inside another panel (the dashboard row): no outer border. */
  bare?: boolean;
}) {
  const { data, today } = usePlan();
  const cal = useCalendar();
  const linkedBidPackages = data.linkedBidPackages ?? [];
  const shown = groups.flatMap((g) => {
    if (isBiddingTaskGroup(g)) {
      const matchingBidSteps = linkedBidPackages.flatMap((p) => p.steps).filter((s) => bidStepMatches(filter, s, today));
      return filter !== 'all' && matchingBidSteps.length === 0 ? [] : [{ group: g, steps: [] as Step[] }];
    }
    const steps = stepsByDeadline(cal, event.eventDate, g.steps).filter((s) => stepMatches(filter, cal, event.eventDate, s, today));
    return filter !== 'all' && steps.length === 0 ? [] : [{ group: g, steps }];
  });

  if (shown.length === 0) {
    return (
      <div className={cn(!bare && 'rounded-card border border-line bg-surface')}>
        <EmptyState icon="list-check" title="Không có bước việc nào khớp bộ lọc" text="Chọn bộ lọc khác để xem các bước việc còn lại." />
      </div>
    );
  }

  return (
    <div className={cn(!bare && 'overflow-hidden rounded-card border border-line bg-surface shadow-card')}>
      {PHASES.map((phase) => {
        const items = shown.filter((x) => x.group.phase === phase.id);
        if (items.length === 0) return null;
        return (
          <section key={phase.id} aria-label={phase.title}>
            <h3 className="border-b border-line px-3 pb-1.5 pt-3 text-xs font-semibold text-ink-muted">
              {phase.title} <span className="font-normal">· {items.length} nhóm việc</span>
            </h3>
            {items.map(({ group, steps }) => (
              <GroupBlock key={group.id} event={event} group={group} steps={steps} filter={filter} expansion={expansion} forceOpen={filter !== 'all'} />
            ))}
          </section>
        );
      })}
    </div>
  );
}

function SyncedBiddingGroupBody({
  event,
  packages,
  filter,
}: {
  event: SceEvent;
  packages: ReadonlyArray<EventLinkedBidPackage>;
  filter: StepFilter;
}) {
  const { today } = usePlan();
  const visiblePackages = filter === 'all'
    ? packages
    : packages
        .map((p) => ({ ...p, steps: p.steps.filter((s) => bidStepMatches(filter, s, today)) }))
        .filter((p) => p.steps.length > 0);

  return (
    <div className="border-t border-line bg-surface">
      <p className="flex items-start gap-2 bg-surface-2/50 px-3 py-2 text-xs text-ink-2">
        <Icon name="info" size={14} className="mt-0.5 shrink-0 text-ink-muted" />
        <span>
          Tiến độ đồng bộ tự động từ phân hệ Đấu thầu — mọi thao tác khởi tạo, chỉnh sửa và cập nhật bước việc thực hiện bên phân hệ Đấu thầu.
        </span>
      </p>
      {visiblePackages.length === 0 ? (
        <div className="border-t border-line px-4 py-3 text-sm text-ink-muted">
          Chưa có gói thầu nào liên kết với sự kiện này. Cán bộ được phân công chủ trì bấm{' '}
          <Link href={`/bidding?event=${event.id}`} className="font-medium text-link underline-offset-2 hover:underline">
            Phân hệ Đấu thầu
          </Link>{' '}
          để khởi tạo gói thầu và gắn với sự kiện, hệ thống sẽ tự động hiển thị toàn bộ công việc theo tiến độ tại đây.
        </div>
      ) : (
        <div className="divide-y divide-line border-t border-line">
          {visiblePackages.map((lp) => {
            const statusTone = lp.completed ? 'emerald' : lp.overdueSteps > 0 ? 'red' : 'blue';
            const statusLabel = lp.completed ? 'Hoàn thành' : lp.overdueSteps > 0 ? `Chậm ${lp.overdueSteps} bước` : 'Đang thực hiện';
            return (
              <div key={lp.id} className="space-y-2 px-3 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{lp.name}</span>
                      <Badge tone={statusTone}>{statusLabel}</Badge>
                    </div>
                    <p className="text-xs text-ink-muted">
                      {[
                        lp.missionTitle ? `Nhiệm vụ: ${lp.missionTitle}` : '',
                        `Chủ trì: ${lp.ownerName}`,
                        lp.budget !== null ? `Dự toán: ${formatVnd(lp.budget)}` : '',
                        lp.winningBid !== null ? `Giá trúng: ${formatVnd(lp.winningBid)}` : '',
                        lp.contractor ? `Nhà thầu: ${lp.contractor}` : '',
                      ].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-28"><ProgressBar value={lp.doneSteps} max={Math.max(lp.totalSteps, 1)} label={lp.name} compact /></span>
                    <span className="text-xs tabular-nums text-ink-muted">{lp.doneSteps}/{lp.totalSteps} xong</span>
                    <Link href={`/bidding?pkg=${lp.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-link underline-offset-2 hover:underline">
                      <span>Xem ở Đấu thầu</span>
                      <Icon name="external-link" size={12} />
                    </Link>
                  </div>
                </div>
                {lp.steps.length === 0 ? (
                  <p className="text-xs text-ink-muted">Gói thầu chưa có bước công việc nào.</p>
                ) : (
                  <ul className="divide-y divide-line rounded-control border border-line bg-surface-2/40">
                    {lp.steps.map((s) => {
                      const days = calendarDaysBetween(today, s.deadline);
                      const state = s.completed ? 'done' : s.overdue ? 'overdue' : s.dueSoon ? 'due_soon' : 'upcoming';
                      const status = deadlineStatus(state, days);
                      return (
                        <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-xs">
                          <span className="flex min-w-0 flex-1 basis-56 items-center gap-2">
                            <Icon
                              name={s.completed ? 'circle-check' : s.overdue ? 'alert-triangle' : 'clock'}
                              size={14}
                              className={cn(
                                'shrink-0',
                                s.completed ? 'text-success-ink' : s.overdue ? 'text-danger-ink' : s.dueSoon ? 'text-warning-ink' : 'text-ink-muted',
                              )}
                            />
                            <span className={cn('min-w-0 font-medium text-ink', s.completed && 'line-through text-ink-muted')}>{s.name}</span>
                          </span>
                          <span className={cn('tabular-nums', TONE_CLASS[status.tone])}>
                            {shortDate(s.deadline, today)}{!s.completed && ` · ${status.text}`}
                          </span>
                          <span className="w-36 truncate text-ink-2">
                            {s.completed && s.completedByName ? `Xong: ${s.completedByName}` : lp.ownerName}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function GroupBlock({ event, group, steps, filter, expansion, forceOpen }: {
  event: SceEvent; group: PlanGroup; steps: ReadonlyArray<Step>; filter: StepFilter; expansion: Expansion; forceOpen: boolean;
}) {
  const { data, permsOf, today, openNote, openStep, openGroup, deleteGroup, clearNote } = usePlan();
  const [linkingBid, setLinkingBid] = useState(false);
  const cal = useCalendar();
  const perms = permsOf(event.id);
  const open = forceOpen || expansion.isOpen(group.id);
  const isBiddingGroup = isBiddingTaskGroup(group);
  const linkedBidPackages = data.linkedBidPackages ?? [];
  const linkableBidMissions = data.linkableBidMissions ?? [];
  const p = isBiddingGroup
    ? {
        total: linkedBidPackages.reduce((n, pkg) => n + pkg.totalSteps, 0),
        done: linkedBidPackages.reduce((n, pkg) => n + pkg.doneSteps, 0),
        overdue: linkedBidPackages.reduce((n, pkg) => n + pkg.overdueSteps, 0),
      }
    : groupProgress(cal, event.eventDate, group, today);
  const bodyId = `group-body-${group.id}`;
  const removable = perms.assign || group.steps.every((s) => s.assigneeUserId === null && s.completedAt === null);
  const menu: RowMenuItem[] = isBiddingGroup || !perms.write
    ? []
    : [
        { id: 'add-step', label: 'Thêm bước việc', icon: 'plus', onSelect: () => openStep(event.id, group.id) },
        { id: 'edit', label: 'Sửa nhóm việc', icon: 'pencil', onSelect: () => openGroup(event.id, group.phase, group.id) },
        { id: 'note', label: group.note ? 'Sửa ghi chú nhanh' : 'Thêm ghi chú nhanh', icon: 'file-text', onSelect: () => openNote(event.id, group.id) },
        ...(group.note ? [{ id: 'clear-note', label: 'Xóa ghi chú', icon: 'x' as const, onSelect: () => void clearNote(event, group) }] : []),
        ...(removable ? [{ id: 'delete', label: 'Xóa nhóm việc', icon: 'trash' as const, tone: 'danger' as const, onSelect: () => void deleteGroup(event, group) }] : []),
      ];

  return (
    <div id={`group-${group.id}`} className="border-b border-line last:border-b-0">
      <div className="flex items-center gap-1 bg-surface-2 pr-1">
        <h4 className="min-w-0 flex-1">
          <button type="button" aria-expanded={open} aria-controls={bodyId} disabled={forceOpen} onClick={() => expansion.toggle(group.id)}
            className="flex min-h-touch w-full flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5 text-left disabled:cursor-default">
            <span className="flex min-w-0 flex-1 basis-56 items-center gap-2">
              <Icon name="chevron-right" size={16} className={cn('shrink-0 text-ink-muted transition-transform', open && 'rotate-90')} />
              <span className="min-w-0 text-sm font-semibold text-ink">{group.name}</span>
            </span>
            <span className="hidden text-xs text-ink-muted sm:inline">Phụ trách: {group.leadPerson || UNASSIGNED}</span>
            {p.overdue > 0 && <span className="text-xs font-medium text-danger-ink">{p.overdue} quá hạn</span>}
            {isBiddingGroup && p.total === 0 ? (
              <span className="text-xs text-ink-muted">Chưa có gói thầu liên kết</span>
            ) : (
              <span className="text-xs tabular-nums text-ink-muted">{p.done}/{p.total} xong</span>
            )}
          </button>
        </h4>
        {isBiddingGroup && linkableBidMissions.length > 0 && (
          <Button variant="ghost" icon="plus" onClick={() => setLinkingBid(true)}>
            Liên kết gói thầu
          </Button>
        )}
        {isBiddingGroup && (
          <Link
            href={`/bidding?event=${event.id}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-badge border border-line bg-surface px-2 py-1 text-xs font-medium text-link hover:bg-selected"
          >
            <Icon name="briefcase" size={12} />
            <span>Phân hệ Đấu thầu</span>
          </Link>
        )}
        {!isBiddingGroup && perms.write && <IconButton icon="plus" label={`Thêm bước việc vào "${group.name}"`} onClick={() => openStep(event.id, group.id)} />}
        {menu.length > 0 && <RowMenu label={`Thao tác với nhóm "${group.name}"`} items={menu} />}
      </div>
      {open && (
        <div id={bodyId}>
          {isBiddingGroup ? (
            <SyncedBiddingGroupBody event={event} packages={linkedBidPackages} filter={filter} />
          ) : (
            <>
              {group.note && (
                <p className="flex items-start gap-2 border-t border-line px-3 py-2 text-sm text-ink-2">
                  <Icon name="info" size={14} className="mt-0.5 shrink-0 text-ink-muted" />
                  <span className="min-w-0 whitespace-pre-line"><span className="font-medium text-ink">Ghi chú:</span> {group.note}</span>
                </p>
              )}
              {steps.length === 0 ? (
                <p className="border-t border-line px-3 py-3 text-sm text-ink-muted">Nhóm chưa có bước việc nào.</p>
              ) : (
                <ul>
                  {steps.map((s) => <StepRow key={s.id} event={event} groupId={group.id} step={s} open={expansion.isOpen(s.id)} onToggle={() => expansion.toggle(s.id)} />)}
                </ul>
              )}
            </>
          )}
        </div>
      )}
      {linkingBid && (
        <LinkBiddingMissionDialog event={event} missions={linkableBidMissions} onClose={() => setLinkingBid(false)} />
      )}
    </div>
  );
}

function StepRow({ event, groupId, step, open, onToggle }: { event: SceEvent; groupId: GroupId; step: Step; open: boolean; onToggle: () => void }) {
  const { data, permsOf, today, toggleStep, openStep, openSubTasks, openLinks, deleteStep } = usePlan();
  const cal = useCalendar();
  const perms = permsOf(event.id);
  const deadline = deadlineOf(cal, event.eventDate, step);
  const status = deadlineStatus(stepState(cal, event.eventDate, step, today), calendarDaysBetween(today, deadline));
  const done = step.completedAt !== null;
  const template = step.templateKey ? templateOf(step.templateKey, event.id, data.templates) : null;
  const subDone = step.subTasks.filter((t) => t.completed).length;
  const detailId = `step-detail-${step.id}`;
  const completable = perms.completable.includes(step.id);
  // Someone holds it or finished it: removing it is the department's call (progress.deleteStep refuses a chuyên viên).
  const removable = perms.write && (perms.assign || (step.assigneeUserId === null && !done));

  const deadlineText = (
    <span className={cn('tabular-nums', TONE_CLASS[status.tone])}>
      {shortDate(deadline, today)}{!done && ` · ${status.text}`}
    </span>
  );
  const assignee = <span className={step.assignee ? 'text-ink-2' : 'text-ink-muted'}>{step.assignee || UNASSIGNED}</span>;
  const subTasks = step.subTasks.length > 0 ? <span className="tabular-nums text-ink-muted" title="Việc nhỏ đã xong">{subDone}/{step.subTasks.length}</span> : null;
  const menu: RowMenuItem[] = [
    { id: 'detail', label: open ? 'Thu gọn chi tiết' : 'Xem chi tiết', icon: 'eye', onSelect: onToggle },
    ...(perms.write ? [{ id: 'edit', label: 'Sửa bước việc', icon: 'pencil' as const, onSelect: () => openStep(event.id, groupId, step.id) }] : []),
    { id: 'subtasks', label: `Việc nhỏ (${step.subTasks.length})`, icon: 'list-check', onSelect: () => openSubTasks(event.id, step.id) },
    { id: 'links', label: `Tài liệu đính kèm (${step.links.length})`, icon: 'paperclip', onSelect: () => openLinks(event.id, step.id) },
    ...(template ? [{ id: 'template', label: `Biểu mẫu: ${template.title}`, icon: 'file-signature' as const, href: template.href }] : []),
    ...(removable ? [{ id: 'delete', label: 'Xóa bước việc', icon: 'trash' as const, tone: 'danger' as const, onSelect: () => void deleteStep(event, step) }] : []),
  ];

  return (
    <li id={`step-${step.id}`} tabIndex={-1} className="border-t border-line focus-visible:-outline-offset-2">
      <div className="flex items-start gap-1 pl-1 pr-1 sm:pl-2 md:items-center">
        <button type="button" aria-expanded={open} aria-controls={detailId} aria-label={`Chi tiết bước "${step.name}"`} title="Xem chi tiết" onClick={onToggle}
          className="inline-flex size-touch shrink-0 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink">
          <Icon name="chevron-right" size={16} className={cn('transition-transform', open && 'rotate-90')} />
        </button>
        <div className="min-w-0 flex-1">
          <Checkbox name={`done-${step.id}`} checked={done} dim label={step.name} disabled={!completable} onChange={(v) => void toggleStep(event.id, step, v)} />
          <p className="-mt-1 flex flex-wrap gap-x-3 gap-y-0.5 pb-2 pl-7 text-xs md:hidden">
            {deadlineText}
            {assignee}
            {subTasks && <span>Việc nhỏ {subTasks}</span>}
          </p>
        </div>
        <div className="hidden min-h-touch shrink-0 items-center gap-4 text-xs md:flex">
          <span className="flex w-16 items-center justify-end text-ink-muted">
            {step.links.length > 0 && <Icon name="paperclip" size={14} label={`${step.links.length} tài liệu đính kèm`} />}
            {template && <IconButton icon="file-signature" label={`Xem biểu mẫu: ${template.title}`} href={template.href} />}
          </span>
          <span className="w-36">{deadlineText}</span>
          <span className="w-36 truncate">{assignee}</span>
          <span className="w-8 text-right">{subTasks}</span>
        </div>
        <div className="flex min-h-touch items-center">
          <RowMenu label={`Thao tác với bước "${step.name}"`} items={menu} />
        </div>
      </div>
      {open && <StepDetail id={detailId} event={event} step={step} template={template} canWrite={perms.write} />}
    </li>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-ink-muted">{label}</p>
      <div className="mt-0.5 text-sm text-ink-2">{children}</div>
    </div>
  );
}

function StepDetail({ id, event, step, template, canWrite }: {
  id: string; event: SceEvent; step: Step; template: { title: string; href: string } | null; canWrite: boolean;
}) {
  const { setSubTask, openSubTasks, openLinks } = usePlan();
  const cal = useCalendar();
  const subDone = step.subTasks.filter((t) => t.completed).length;
  return (
    <div id={id} className="grid gap-3 pb-3 pl-12 pr-3 sm:grid-cols-2 sm:pl-20">
      {step.requirement && (
        <div className="sm:col-span-2">
          <Field label="Yêu cầu theo quy trình"><p className="whitespace-pre-line">{step.requirement}</p></Field>
        </div>
      )}
      <Field label="Hạn chót">
        {formatVNDate(deadlineOf(cal, event.eventDate, step), { weekday: true })} · {offsetLabel(step)}
      </Field>
      <Field label="Phụ trách">
        {step.assignee || UNASSIGNED}
        {step.completedAt && step.completedBy && <span className="text-ink-muted"> · Đánh dấu xong bởi {step.completedBy}</span>}
      </Field>
      <div className="sm:col-span-2">
        <Field label={`Việc nhỏ (${subDone}/${step.subTasks.length})`}>
          {step.subTasks.length === 0 ? (
            <p className="text-ink-muted">Chưa có việc nhỏ.</p>
          ) : (
            <div className="grid gap-x-4 sm:grid-cols-2">
              {step.subTasks.map((t) => (
                <Checkbox key={t.id} name={`subtask-${t.id}`} checked={t.completed} dim label={t.name} disabled={!canWrite} onChange={(v) => void setSubTask(event.id, step.id, t.id, v)} />
              ))}
            </div>
          )}
        </Field>
      </div>
      <Field label={`Tài liệu đính kèm (${step.links.length})`}>
        {step.links.length === 0 ? (
          <p className="text-ink-muted">Chưa có tài liệu.</p>
        ) : (
          <ul className="space-y-0.5">
            {step.links.map((l) => (
              <li key={l.id} className="min-w-0">
                <a href={l.url} target="_blank" rel="noopener noreferrer" title={l.url} className="inline-flex max-w-full items-center gap-1 font-medium text-link underline-offset-2 hover:underline">
                  <span className="truncate">{l.name}</span>
                  <Icon name="external-link" size={12} className="shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </Field>
      <Field label="Biểu mẫu">
        {template ? (
          <Link href={template.href} className="font-medium text-link underline-offset-2 hover:underline">{template.title}</Link>
        ) : (
          <span className="text-ink-muted">Chưa gắn biểu mẫu</span>
        )}
      </Field>
      {canWrite && (
        <div className="flex flex-wrap gap-1 sm:col-span-2">
          <Button variant="ghost" icon="list-check" onClick={() => openSubTasks(event.id, step.id)}>Quản lý việc nhỏ</Button>
          <Button variant="ghost" icon="paperclip" onClick={() => openLinks(event.id, step.id)}>Quản lý tài liệu</Button>
        </div>
      )}
    </div>
  );
}

/** An event with no groups yet: apply the standard process or add a group. */
export function PlanEmpty({ event, primary }: { event: SceEvent; primary: boolean }) {
  const { permsOf, applyTemplate, openGroup } = usePlan();
  const perms = permsOf(event.id);
  return (
    <EmptyState
      icon="list-check"
      title="Sự kiện chưa có nhóm việc"
      text="Áp dụng quy trình chuẩn SCE để có sẵn các nhóm việc và bước việc, hoặc tự thêm nhóm việc."
      action={perms.write ? (
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant={primary ? 'primary' : 'secondary'} icon="check" onClick={() => void applyTemplate(event)}>Áp dụng quy trình chuẩn SCE</Button>
          <Button variant="secondary" icon="plus" onClick={() => openGroup(event.id, 'phase_prepare')}>Thêm nhóm việc</Button>
        </div>
      ) : undefined}
    />
  );
}
