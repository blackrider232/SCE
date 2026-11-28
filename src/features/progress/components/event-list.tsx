'use client';

// The dashboard's event list: one row per event (name, date and countdown, department, progress, late steps). A row is a
// link to the event's own page, /events/<id>/overview; the task tree is not expanded here. Long lists are paged.

import Link from 'next/link';
import { Badge, Button, ProgressBar, RowMenu, StatusBadge, cn, type RowMenuItem } from '@/components/ui';
import { formatCountdown, formatVNDate } from '@/core/dates';
import { departmentByName, EVENT_TYPES } from '@/core/vocab';
import type { VisiblePlan } from '../domain/dashboard';
import { usePlan } from './plan-context';

/** Rows per page. The dashboard keeps every event in memory, so this bounds what is drawn, not what is fetched. */
export const PAGE_SIZE = 20;

export function EventList({ visible, page, onPage }: { visible: ReadonlyArray<VisiblePlan>; page: number; onPage: (page: number) => void }) {
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const rows = visible.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <div aria-hidden="true" className="hidden items-center gap-4 border-b border-line bg-surface-2 py-2 pl-4 pr-14 text-xs font-medium text-ink-muted lg:flex">
        <span className="min-w-0 flex-1">Sự kiện</span>
        <span className="hidden w-28 xl:block">Loại hình</span>
        <span className="w-40">Ngày tổ chức</span>
        <span className="hidden w-44 2xl:block">Địa điểm</span>
        <span className="hidden w-32 xl:block">Phòng chủ trì</span>
        <span className="w-32">Tiến độ</span>
        <span className="w-16 text-right">Quá hạn</span>
      </div>
      <ul>
        {rows.map((v) => <EventRow key={v.summary.plan.event.id} row={v} />)}
      </ul>
      {visible.length > PAGE_SIZE && (
        <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-2 px-4 py-2 text-sm text-ink-muted">
          <span aria-live="polite">Hiển thị {current * PAGE_SIZE + 1} đến {current * PAGE_SIZE + rows.length} trên {visible.length} sự kiện</span>
          <span className="flex items-center gap-2">
            <Button variant="secondary" icon="arrow-left" disabled={current === 0} onClick={() => onPage(current - 1)}>Trước</Button>
            <span className="tabular-nums">Trang {current + 1}/{pageCount}</span>
            <Button variant="secondary" disabled={current >= pageCount - 1} onClick={() => onPage(current + 1)}>Sau</Button>
          </span>
        </nav>
      )}
    </div>
  );
}

/** A search that matched inside the plan says where, because the plan is not shown in the list. */
function matchHint(row: VisiblePlan): string | null {
  const { match } = row;
  if (!match) return null;
  return `${match.kind === 'step' ? 'Bước' : 'Nhóm'} "${match.name}"${match.moreGroups > 0 ? ` (+${match.moreGroups} nhóm khác)` : ''}`;
}

function EventRow({ row }: { row: VisiblePlan }) {
  const { permsOf, editEvent, deleteEvent } = usePlan();
  const { summary } = row;
  const { event } = summary.plan;
  const perms = permsOf(event.id);
  const openHref = `/events/${event.id}/overview`;
  const isToday = summary.countdown.kind === 'today';
  const { done, total, overdue } = summary.progress;
  const dept = departmentByName(event.department).shortName;
  const hint = matchHint(row);
  const menu: RowMenuItem[] = [
    { id: 'open', label: 'Mở sự kiện', icon: 'external-link', href: openHref },
    { id: 'plan', label: 'Mở kế hoạch', icon: 'list-check', href: `/events/${event.id}/plan` },
    ...(perms.edit ? [{ id: 'edit', label: 'Sửa thông tin sự kiện', icon: 'pencil' as const, onSelect: () => editEvent(event.id) }] : []),
    ...(perms.remove ? [{ id: 'delete', label: 'Xóa sự kiện', icon: 'trash' as const, tone: 'danger' as const, onSelect: () => void deleteEvent(event) }] : []),
  ];
  const countdown = (
    <span className={cn(summary.inDailyWindow ? 'text-warning-ink' : 'text-ink-muted')}>{isToday ? 'Hôm nay' : formatCountdown(summary.countdown)}</span>
  );

  return (
    <li id={`event-${event.id}`} className="relative border-t border-line transition-colors first:border-t-0 hover:bg-surface-2">
      <article aria-label={event.name} className="flex items-start gap-1 py-1 pl-4 pr-1 sm:pr-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1 py-2 lg:flex-row lg:items-center lg:gap-4">
          <div className="min-w-0 flex-1">
            {/* The link stretches over the whole row; the row menu sits above it. */}
            <Link
              href={openHref}
              className="line-clamp-2 font-semibold text-ink after:absolute after:inset-0 hover:text-link focus-visible:after:-outline-offset-2 focus-visible:after:outline-2 focus-visible:after:outline-focus"
            >
              {event.name}
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
              {/* What has no column at this width sits under the name. */}
              <span className="xl:hidden"><StatusBadge registry={EVENT_TYPES} value={event.type} size="sm" /></span>
              {isToday && <Badge tone="emerald" pulse>Hôm nay diễn ra</Badge>}
              {summary.inDailyWindow && !isToday && <Badge tone="amber" icon="bell">Báo cáo hằng ngày</Badge>}
              {summary.complete && <Badge tone="emerald" icon="check">Đã hoàn thành</Badge>}
              <span className="truncate 2xl:hidden">{event.location || 'Chưa chốt địa điểm'}</span>
            </div>
            {hint && <p className="mt-1 truncate text-xs text-ink-2">Khớp trong kế hoạch: {hint}</p>}
          </div>
          {/* Below lg: one meta line instead of the columns. */}
          <p className="flex flex-wrap gap-x-3 text-xs text-ink-2 lg:hidden">
            <span>{formatVNDate(event.eventDate)} · {countdown}</span>
            <span>{dept}</span>
            <span className="tabular-nums">{done}/{total} bước việc</span>
            {overdue > 0 && <span className="font-medium text-danger-ink">{overdue} quá hạn</span>}
          </p>
          <div className="hidden w-28 xl:block"><StatusBadge registry={EVENT_TYPES} value={event.type} size="sm" /></div>
          <div className="hidden w-40 text-sm lg:block">
            <p className="tabular-nums text-ink">{formatVNDate(event.eventDate, { weekday: true })}</p>
            <p className="text-xs">{countdown}</p>
          </div>
          <p className="hidden w-44 truncate text-sm text-ink-2 2xl:block" title={event.location}>{event.location || 'Chưa chốt'}</p>
          <p className="hidden w-32 truncate text-sm text-ink-2 xl:block" title={event.department}>{dept}</p>
          <div className="hidden w-32 lg:block">
            <ProgressBar value={done} max={total} label={`Tiến độ "${event.name}"`} compact />
            <p className="mt-1 text-xs tabular-nums text-ink-muted">{done}/{total} bước việc</p>
          </div>
          <p className={cn('hidden w-16 text-right text-sm tabular-nums lg:block', overdue > 0 ? 'font-medium text-danger-ink' : 'text-ink-muted')}>
            {overdue > 0 ? overdue : '–'}
          </p>
        </div>
        <div className="relative z-10 flex min-h-touch items-center">
          <RowMenu label={`Thao tác với "${event.name}"`} items={menu} />
        </div>
      </article>
    </li>
  );
}
