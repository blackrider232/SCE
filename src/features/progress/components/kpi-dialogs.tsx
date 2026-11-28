'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge, Button, Dialog, EmptyState, ProgressBar, StatusBadge } from '@/components/ui';
import { useCalendar, useSettings } from '@/core/auth';
import { formatCountdown, formatVNDate } from '@/core/dates';
import { departmentByName, EVENT_TYPES } from '@/core/vocab';
import { completedSteps, focusSteps, isUpcoming, overdueSteps, type PlanSummary, type StepRef } from '../domain/dashboard';
import { shortDate } from '../domain/plan-filter';
import { UNASSIGNED } from './plan-board';
import { usePlan } from './plan-context';

export type KpiPopup = 'daily' | 'all' | 'completed' | 'overdue';

/** The same words as the task list: 'Quá hạn 2 ngày', 'Hạn hôm nay', 'còn 3 ngày'. */
function dayText(days: number): { text: string; cls: string } {
  if (days < 0) return { text: `Quá hạn ${-days} ngày`, cls: 'font-medium text-danger-ink' };
  if (days === 0) return { text: 'Hạn hôm nay', cls: 'font-medium text-warning-ink' };
  return { text: `còn ${days} ngày`, cls: 'text-ink-2' };
}

const planLink = (eventId: string, stepId?: string) => `/events/${eventId}/plan${stepId ? `?step=${stepId}` : ''}`;

function OpenPlan({ eventId, stepId }: { eventId: string; stepId?: string }) {
  return (
    <Link href={planLink(eventId, stepId)} className="inline-flex min-h-touch shrink-0 items-center px-2 text-sm font-medium text-link underline-offset-2 hover:underline">
      Mở kế hoạch
    </Link>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line">{children}</ul>;
}

export function KpiDialog({ popup, summaries, onClose, onOpen }: {
  popup: KpiPopup;
  summaries: ReadonlyArray<PlanSummary>;
  onClose: () => void;
  /** Close and scroll the dashboard to this event (and step). */
  /** Opens the event's own page. */
  onOpen: (eventId: string) => void;
}) {
  const cal = useCalendar();
  const settings = useSettings();
  const { today, permsOf, toggleStep } = usePlan();
  const n = settings.dailyReportThresholdDays;
  const close = <Button variant="secondary" onClick={onClose}>Đóng</Button>;

  if (popup === 'daily') {
    const urgent = summaries.filter((s) => s.inDailyWindow);
    return (
      <Dialog open onClose={onClose} size="xl" icon="bell" title={`Sự kiện cần báo cáo hằng ngày (${urgent.length})`}
        subtitle={`Diễn ra trong ${n} ngày làm việc tới: cập nhật tiến độ và báo cáo Lãnh đạo mỗi ngày`} footer={close}>
        {urgent.length === 0 ? (
          <EmptyState icon="check" title="Không có sự kiện nào cần báo cáo hằng ngày" text={`Sự kiện vào danh sách này khi còn ${n} ngày làm việc trở xuống.`} />
        ) : (
          <List>
            {urgent.map((s) => {
              const { event } = s.plan;
              const focus = focusSteps(cal, s, today);
              return (
                <li key={event.id} className="space-y-2 py-3 first:pt-0">
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1 basis-64">
                      <p className="font-semibold text-ink">{event.name}</p>
                      <p className="text-xs text-ink-muted">{formatVNDate(event.eventDate)} · {event.location || 'Chưa chốt địa điểm'} · {departmentByName(event.department).shortName}</p>
                    </div>
                    <Badge tone={s.countdown.kind === 'today' ? 'emerald' : 'amber'}>{s.countdown.kind === 'today' ? 'Hôm nay diễn ra' : formatCountdown(s.countdown)}</Badge>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-ink-muted">Việc cần chú ý ({focus.total})</p>
                    {focus.shown.length === 0 ? (
                      <p className="text-sm text-ink-2">Không có bước việc quá hạn hay đến hạn trong 3 ngày tới.</p>
                    ) : (
                      <ul className="mt-0.5 space-y-0.5">
                        {focus.shown.map((r) => {
                          const d = dayText(r.days);
                          return (
                            <li key={r.step.id} className="flex items-baseline gap-2 text-sm">
                              <span className="min-w-0 flex-1 text-ink">{r.step.name} <span className="text-xs text-ink-muted">· {r.group.name}</span></span>
                              <span className={`shrink-0 text-xs ${d.cls}`}>{d.text}</span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1">
                    <Button variant="ghost" onClick={() => onOpen(event.id)}>Mở sự kiện</Button>
                    <Button variant="secondary" href={`/events/${event.id}/reports`}>Lập báo cáo hằng ngày</Button>
                  </div>
                </li>
              );
            })}
          </List>
        )}
      </Dialog>
    );
  }

  if (popup === 'all') {
    const upcoming = summaries.filter(isUpcoming);
    return (
      <Dialog open onClose={onClose} size="xl" icon="calendar-check" title={`Sự kiện sắp tới (${upcoming.length})`}
        subtitle={`Các sự kiện chưa diễn ra, gần nhất trước. Tổng ${summaries.length} sự kiện trên hệ thống.`} footer={close}>
        {upcoming.length === 0 ? (
          <EmptyState icon="calendar-check" title="Không có sự kiện nào sắp diễn ra" />
        ) : (
          <List>
            {upcoming.map((s) => {
              const { event } = s.plan;
              return (
                <li key={event.id}>
                  <button type="button" onClick={() => onOpen(event.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-1 py-2.5 text-left hover:bg-surface-2">
                    <span className="min-w-0 flex-1 basis-64">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-ink">{event.name}</span>
                        <StatusBadge registry={EVENT_TYPES} value={event.type} size="sm" />
                      </span>
                      <span className="block text-xs text-ink-muted">{formatVNDate(event.eventDate)} · {formatCountdown(s.countdown)} · {event.location || 'Chưa chốt địa điểm'}</span>
                    </span>
                    <span className="w-36">
                      <ProgressBar value={s.progress.done} max={s.progress.total} label={`Tiến độ "${event.name}"`} compact />
                      <span className="mt-1 block text-xs tabular-nums text-ink-muted">
                        {s.progress.done}/{s.progress.total} bước việc{s.progress.overdue > 0 && <span className="text-danger-ink"> · {s.progress.overdue} quá hạn</span>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </List>
        )}
      </Dialog>
    );
  }

  const isOverdue = popup === 'overdue';
  const refs: StepRef[] = isOverdue ? overdueSteps(cal, summaries, today) : completedSteps(cal, summaries.filter(isUpcoming), today);
  return (
    <Dialog open onClose={onClose} size="3xl" icon={isOverdue ? 'alert-triangle' : 'check'}
      title={isOverdue ? `Việc quá hạn (${refs.length})` : `Bước việc đã hoàn thành (${refs.length})`}
      subtitle={isOverdue ? 'Bước việc chưa xong đã qua hạn chót, quá hạn lâu nhất trước' : 'Của các sự kiện sắp tới, mới hoàn thành nhất trước'}
      footer={close}>
      {refs.length === 0 ? (
        isOverdue
          ? <EmptyState icon="check" title="Không có việc quá hạn" text="Mọi bước việc đều đang trong hạn hoặc đã hoàn thành." />
          : <EmptyState icon="check" title="Chưa có bước việc nào hoàn thành" />
      ) : (
        <List>
          {refs.map((r) => (
            <li key={r.step.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 py-2.5">
              <div className="min-w-0 flex-1 basis-72">
                <p className="text-sm font-medium text-ink">{r.step.name}</p>
                <p className="text-xs text-ink-muted">
                  {r.event.name} · {r.group.name} · {isOverdue ? `Phụ trách: ${r.step.assignee || UNASSIGNED}` : `Xong bởi: ${r.step.completedBy ?? 'Không rõ'}`}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end">
                {isOverdue && (
                  <span className="text-xs tabular-nums"><span className="text-ink-muted">Hạn {shortDate(r.deadline, today)} · </span><span className={dayText(r.days).cls}>{dayText(r.days).text}</span></span>
                )}
                <span className="flex items-center">
                  {isOverdue && permsOf(r.event.id).write && (
                    <Button variant="ghost" icon="check" onClick={() => void toggleStep(r.event.id, r.step, true)}>Đánh dấu xong</Button>
                  )}
                  <OpenPlan eventId={r.event.id} stepId={r.step.id} />
                </span>
              </div>
            </li>
          ))}
        </List>
      )}
    </Dialog>
  );
}
