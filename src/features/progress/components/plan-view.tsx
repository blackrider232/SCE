'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, MenuButton, ProgressBar, Tabs, type RowMenuItem } from '@/components/ui';
import { useCalendar } from '@/core/auth';
import { defaultOpenGroups, STEP_FILTERS, stepFilterCounts, type StepFilter } from '../domain/plan-filter';
import { eventProgress } from '../domain/schedule';
import { PlanBiddingSection } from './plan-bidding-section';
import { PlanEmpty, PlanGroups, type Expansion } from './plan-board';
import { PlanProvider, usePlan, type PlanScreenData } from './plan-context';

/**
 * One event's plan inside the event layout, whose band already names the event and offers "In kế hoạch": a quiet
 * progress line, the step filter with the plan's actions, then the task list.
 */
export function PlanView({ data, focusStepId }: { data: PlanScreenData; focusStepId?: string }) {
  const router = useRouter();
  return (
    <PlanProvider data={data} afterDelete={() => router.push('/events')}>
      <Plan focusStepId={focusStepId} />
    </PlanProvider>
  );
}

function Plan({ focusStepId }: { focusStepId?: string }) {
  const { data, today, permsOf, editEvent, deleteEvent, applyTemplate, openGroup } = usePlan();
  const cal = useCalendar();
  const plan = data.plans[0]!;
  const { event } = plan;
  const perms = permsOf(event.id);
  const progress = useMemo(() => eventProgress(cal, plan, today), [cal, plan, today]);
  const counts = useMemo(() => stepFilterCounts(cal, plan, today), [cal, plan, today]);
  const focusGroup = focusStepId ? plan.groups.find((g) => g.steps.some((s) => s.id === focusStepId)) : undefined;

  const [filter, setFilter] = useState<StepFilter>('all');
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set([
    ...defaultOpenGroups(cal, event.eventDate, plan.groups, today),
    ...(focusGroup && focusStepId ? [focusGroup.id, focusStepId] : []),
  ]));
  const expansion: Expansion = {
    isOpen: (id) => opened.has(id),
    toggle: (id) => setOpened((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    }),
  };

  // Arriving from a link with ?step= (the overdue list): scroll to that step once.
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current || !focusStepId) return;
    focused.current = true;
    const el = document.getElementById(`step-${focusStepId}`);
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  }, [focusStepId]);

  const actions: RowMenuItem[] = [
    ...(perms.edit ? [{ id: 'edit', label: 'Sửa thông tin sự kiện', icon: 'pencil' as const, onSelect: () => editEvent(event.id) }] : []),
    ...(perms.write && plan.groups.length > 0 ? [{ id: 'template', label: 'Áp dụng quy trình chuẩn SCE', icon: 'layers' as const, onSelect: () => void applyTemplate(event) }] : []),
    ...(perms.remove ? [{ id: 'delete', label: 'Xóa sự kiện', icon: 'trash' as const, tone: 'danger' as const, onSelect: () => void deleteEvent(event) }] : []),
  ];
  const tabs = STEP_FILTERS.map((f) => ({ id: f.id, label: f.label, count: counts[f.id] }));

  return (
    <article aria-label={event.name} className="space-y-3">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">
          <span className="w-40"><ProgressBar value={progress.done} max={progress.total} label="Tiến độ bước việc" compact /></span>
          <span className="tabular-nums">{progress.done}/{progress.total} bước việc xong ({progress.percent}%)</span>
          {progress.overdue > 0 && <span className="font-medium text-danger-ink">{progress.overdue} bước việc quá hạn</span>}
          {event.leadPerson && <span className="text-ink-muted">Phụ trách: {event.leadPerson}</span>}
        </div>
        {event.note && (
          <p className="text-sm text-ink-2"><span className="font-medium text-ink">Chỉ đạo chung:</span> {event.note}</p>
        )}
      </div>

      {plan.groups.length === 0 ? (
        <div className="rounded-card border border-line bg-surface">
          <PlanEmpty event={event} primary />
          {actions.length > 0 && <div className="flex justify-center pb-4"><MenuButton label="Thao tác" variant="ghost" items={actions} /></div>}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 max-w-full">
              <Tabs items={tabs} value={filter} variant="segmented" onChange={(id) => {
                const f = id as StepFilter;
                setFilter(f);
                if (f === 'all') setOpened(new Set(defaultOpenGroups(cal, event.eventDate, plan.groups, today)));
              }} />
            </div>
            <span className="flex-1" />
            {perms.write && <Button variant="secondary" icon="plus" onClick={() => openGroup(event.id, 'phase_prepare')}>Thêm nhóm việc</Button>}
            {actions.length > 0 && <MenuButton label="Thao tác" items={actions} />}
          </div>
          <PlanGroups event={event} groups={plan.groups} filter={filter} expansion={expansion} />
        </>
      )}
      <PlanBiddingSection
        event={event}
        linkedBidPackages={data.linkedBidPackages ?? []}
        linkableBidMissions={data.linkableBidMissions ?? []}
      />
    </article>
  );
}
