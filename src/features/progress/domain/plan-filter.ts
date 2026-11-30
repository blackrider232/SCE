// The plan's task-list view: the step filter, its counts, which groups open by
// default and the short deadline date. Pure; the plan page and the dashboard
// share it so a step reads the same on both.

import type { IsoDate } from '@/core/brand';
import { calendarDaysBetween, formatVNDate, type WorkCalendar } from '@/core/dates';
import { foldVi } from '@/core/text';
import type { EventPlan, Step } from '../contract';
import { deadlineOf, stepState } from './schedule';

/** The bidding task group is single-lead on events and mirrors packages/steps from the Bidding module. */
export const isBiddingTaskGroup = (group: { name: string }): boolean => foldVi(group.name).includes('dau thau');

export function bidStepMatches(
  f: StepFilter,
  step: { completed: boolean; deadline: IsoDate; overdue: boolean },
  today: IsoDate,
): boolean {
  if (f === 'all') return true;
  if (f === 'done') return step.completed;
  if (step.completed) return false;
  if (f === 'open') return true;
  if (f === 'overdue') return step.overdue;
  const days = calendarDaysBetween(today, step.deadline);
  return !step.overdue && days <= DUE_WEEK_DAYS;
}

export type StepFilter = 'all' | 'overdue' | 'due_week' | 'open' | 'done';

/** "Sắp đến hạn": open steps due today or within this many calendar days. */
export const DUE_WEEK_DAYS = 7;

export const STEP_FILTERS: ReadonlyArray<{ id: StepFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'overdue', label: 'Quá hạn' },
  { id: 'due_week', label: `Sắp đến hạn (${DUE_WEEK_DAYS} ngày)` },
  { id: 'open', label: 'Chưa xong' },
  { id: 'done', label: 'Đã xong' },
];

type PlanGroup = EventPlan['groups'][number];

export function stepMatches(f: StepFilter, cal: WorkCalendar, eventDate: IsoDate, step: Step, today: IsoDate): boolean {
  if (f === 'all') return true;
  const done = step.completedAt !== null;
  if (f === 'done') return done;
  if (done) return false;
  if (f === 'open') return true;
  const days = calendarDaysBetween(today, deadlineOf(cal, eventDate, step));
  return f === 'overdue' ? days < 0 : days >= 0 && days <= DUE_WEEK_DAYS;
}

export function stepFilterCounts(cal: WorkCalendar, plan: EventPlan, today: IsoDate): Record<StepFilter, number> {
  const steps = plan.groups.flatMap((g) => g.steps);
  const count = (f: StepFilter) => steps.filter((s) => stepMatches(f, cal, plan.event.eventDate, s, today)).length;
  return { all: steps.length, overdue: count('overdue'), due_week: count('due_week'), open: count('open'), done: count('done') };
}

/** Per group: steps done, steps late. */
export function groupProgress(cal: WorkCalendar, eventDate: IsoDate, group: Pick<PlanGroup, 'steps'>, today: IsoDate): { done: number; total: number; overdue: number } {
  const states = group.steps.map((s) => stepState(cal, eventDate, s, today));
  return { done: states.filter((s) => s === 'done').length, total: states.length, overdue: states.filter((s) => s === 'overdue').length };
}

/**
 * Groups open when the plan is first shown: those with a late step or one due within DUE_WEEK_DAYS. Fully done groups
 * stay shut. When nothing is urgent, the first group with open steps opens so the list never starts as headers only.
 */
export function defaultOpenGroups(cal: WorkCalendar, eventDate: IsoDate, groups: ReadonlyArray<PlanGroup>, today: IsoDate): string[] {
  const urgent = groups.filter((g) => g.steps.some((s) => stepMatches('overdue', cal, eventDate, s, today) || stepMatches('due_week', cal, eventDate, s, today)));
  if (urgent.length > 0) return urgent.map((g) => g.id);
  const firstOpen = groups.find((g) => g.steps.some((s) => s.completedAt === null));
  return firstOpen ? [firstOpen.id] : [];
}

/** Always formatted as 'dd/mm/yyyy'. */
export function shortDate(date: IsoDate, _today?: IsoDate): string {
  return formatVNDate(date);
}
