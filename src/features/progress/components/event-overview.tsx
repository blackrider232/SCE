'use client';

// The event's own page, /events/<id>: how it stands (progress, late steps, guests, seats), what to do next, and its
// facts. It replaces expanding the event's row in the list; the full task tree stays on the plan page.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';
import { Badge, Button, MenuButton, ProgressBar, SectionCard, StatStrip, StatusBadge, type RowMenuItem } from '@/components/ui';
import { useCalendar, useSettings } from '@/core/auth';
import { formatCountdown, formatVNDate } from '@/core/dates';
import { departmentByName, EVENT_TYPES } from '@/core/vocab';
import { focusSteps, summarize } from '../domain/dashboard';
import { groupProgress, shortDate } from '../domain/plan-filter';
import { deadlineStatus, DUE_SOON_DAYS, stepState } from '../domain/schedule';
import { PlanProvider, usePlan, type PlanScreenData } from './plan-context';

/** What the guest roster says, worked out by the page that owns both features' data; absent when the actor may not read guests. */
export interface OverviewGuests {
  total: number;
  target: number;
  attending: number;
  pending: number;
  seated: number;
}

const DEADLINE_TONE = { done: 'emerald', danger: 'rose', warning: 'amber', muted: 'slate' } as const;

export function EventOverview({ data, guests }: { data: PlanScreenData; guests: OverviewGuests | null }) {
  const router = useRouter();
  return (
    <PlanProvider data={data} afterDelete={() => router.push('/events')}>
      <Overview guests={guests} />
    </PlanProvider>
  );
}

function Overview({ guests }: { guests: OverviewGuests | null }) {
  const { data, today, permsOf, editEvent, deleteEvent, applyTemplate } = usePlan();
  const cal = useCalendar();
  const settings = useSettings();
  const plan = data.plans[0]!;
  const { event } = plan;
  const perms = permsOf(event.id);
  const summary = useMemo(() => summarize(cal, plan, today, settings), [cal, plan, today, settings]);
  const { progress } = summary;
  const focus = useMemo(() => focusSteps(cal, summary, today, 6), [cal, summary, today]);
  const planHref = `/events/${event.id}/plan`;
  const isToday = summary.countdown.kind === 'today';

  const actions: RowMenuItem[] = [
    ...(perms.edit ? [{ id: 'edit', label: 'Sửa thông tin sự kiện', icon: 'pencil' as const, onSelect: () => editEvent(event.id) }] : []),
    ...(perms.write && plan.groups.length > 0 ? [{ id: 'template', label: 'Áp dụng quy trình chuẩn SCE', icon: 'layers' as const, onSelect: () => void applyTemplate(event) }] : []),
    ...(perms.remove ? [{ id: 'delete', label: 'Xóa sự kiện', icon: 'trash' as const, tone: 'danger' as const, onSelect: () => void deleteEvent(event) }] : []),
  ];

  return (
    <article aria-label={event.name} className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex w-full flex-wrap items-center gap-2 text-sm text-ink-2 sm:w-auto sm:flex-1">
          <StatusBadge registry={EVENT_TYPES} value={event.type} size="sm" />
          {isToday && <Badge tone="emerald" pulse>Hôm nay diễn ra</Badge>}
          {summary.inDailyWindow && !isToday && <Badge tone="amber" icon="bell">Báo cáo hằng ngày</Badge>}
          {summary.complete && <Badge tone="emerald" icon="check">Đã hoàn thành</Badge>}
          <span className={summary.inDailyWindow ? 'text-warning-ink' : 'text-ink-muted'}>{isToday ? 'Hôm nay' : formatCountdown(summary.countdown)}</span>
        </div>
        <Button href={planHref} icon="list-check">Mở kế hoạch</Button>
        {actions.length > 0 && <MenuButton label="Thao tác" items={actions} />}
      </div>

      <StatStrip
        label="Số liệu của sự kiện"
        items={[
          {
            id: 'progress', label: 'Tiến độ', value: progress.done, ofTotal: progress.total, caption: `${progress.percent}% bước việc đã xong`,
            progress: { value: progress.done, max: progress.total }, href: planHref,
          },
          {
            id: 'overdue', label: 'Việc quá hạn', value: progress.overdue, tone: progress.overdue > 0 ? 'rose' : undefined,
            caption: progress.dueSoon > 0 ? `${progress.dueSoon} việc đến hạn trong ${DUE_SOON_DAYS} ngày tới` : 'Không có việc sắp đến hạn', href: planHref,
          },
          ...(guests ? [
            {
              id: 'guests', label: 'Khách mời', value: guests.total, ofTotal: guests.target > 0 ? guests.target : undefined,
              caption: `${guests.attending} xác nhận · ${guests.pending} chờ trả lời`, href: `/events/${event.id}/guests`,
            },
            {
              id: 'seats', label: 'Chỗ ngồi', value: guests.seated, ofTotal: guests.total,
              caption: guests.total - guests.seated > 0 ? `${guests.total - guests.seated} khách chưa xếp chỗ` : 'Đã xếp chỗ cho mọi khách', href: `/events/${event.id}/seating`,
            },
          ] : []),
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="min-w-0 lg:col-span-3">
        <SectionCard title="Cần xử lý ngay" subtitle="Việc quá hạn hoặc đến hạn trong 3 ngày" icon="alert-triangle" actions={<Button variant="ghost" href={planHref}>Xem kế hoạch</Button>}>
          {focus.shown.length === 0 ? (
            <p className="text-sm text-ink-muted">{plan.groups.length === 0 ? 'Sự kiện chưa có kế hoạch công việc.' : 'Không có việc quá hạn hay sắp đến hạn.'}</p>
          ) : (
            <ul className="-my-2 divide-y divide-line">
              {focus.shown.map(({ group, step, deadline, days }) => {
                const status = deadlineStatus(stepState(cal, event.eventDate, step, today), days);
                return (
                  <li key={step.id}>
                    <Link href={`${planHref}?step=${step.id}`} className="flex items-center gap-3 rounded-control py-2.5 hover:bg-surface-2">
                      <span className="w-32 shrink-0"><Badge tone={DEADLINE_TONE[status.tone]}>{status.text}</Badge></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{step.name}</span>
                        <span className="block truncate text-xs text-ink-muted">{group.name} · {step.assignee || 'Chưa phân công'}</span>
                      </span>
                      <span className="shrink-0 text-sm tabular-nums text-ink-muted">{shortDate(deadline, today)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {focus.total > focus.shown.length && (
            <p className="pt-3 text-sm text-ink-muted">Còn {focus.total - focus.shown.length} việc khác trong <Link href={planHref} className="text-link hover:underline">kế hoạch</Link>.</p>
          )}
        </SectionCard>
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-2">
          <SectionCard title="Tiến độ theo nhóm việc" icon="list-check">
            {plan.groups.length === 0 ? (
              <p className="text-sm text-ink-muted">Chưa có nhóm việc nào.</p>
            ) : (
              <ul className="space-y-3">
                {plan.groups.map((g) => {
                  const p = groupProgress(cal, event.eventDate, g, today);
                  return (
                    <li key={g.id}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate text-ink">{g.name}</span>
                        <span className="shrink-0 tabular-nums text-ink-muted">
                          {p.overdue > 0 && <span className="mr-2 font-medium text-danger-ink">{p.overdue} quá hạn</span>}
                          {p.done}/{p.total}
                        </span>
                      </div>
                      <div className="mt-1"><ProgressBar value={p.done} max={p.total} label={`Tiến độ ${g.name}`} compact /></div>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Thông tin sự kiện" icon="info">
            <dl className="space-y-2 text-sm">
              <Fact label="Thời gian">{formatVNDate(event.eventDate, { weekday: true })}, {event.eventTime}</Fact>
              <Fact label="Địa điểm">{event.location || 'Chưa chốt địa điểm'}</Fact>
              <Fact label="Phòng chủ trì">{departmentByName(event.department).shortName}</Fact>
              {event.supportingDepartments.length > 0 && <Fact label="Phối hợp">{event.supportingDepartments.map((d) => departmentByName(d).shortName).join(', ')}</Fact>}
              <Fact label="Phụ trách">{event.leadPerson || 'Chưa phân công'}</Fact>
              {event.targetGuests > 0 && <Fact label="Quy mô">{event.targetGuests} khách</Fact>}
              {event.note && <Fact label="Chỉ đạo chung">{event.note}</Fact>}
            </dl>
          </SectionCard>
        </div>
      </div>
    </article>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-26 shrink-0 text-ink-muted">{label}</dt>
      <dd className="min-w-0 flex-1 text-ink">{children}</dd>
    </div>
  );
}
