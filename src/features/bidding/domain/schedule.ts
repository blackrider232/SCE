// Step deadlines and package progress. Pure. Working days follow the work calendar (weekends and the public holidays
// in the system settings), calendar days count every day.

import type { IsoDate } from '@/core/brand';
import { addCalendarDays, addWorkdays, calendarDaysBetween, type WorkCalendar } from '@/core/dates';
import type { Tone } from '@/core/vocab';
import type { BidPackage, BidStep, DayType } from '../contract';

export const DAY_TYPE: Readonly<Record<DayType, { label: string; short: string }>> = {
  workday: { label: 'Ngày làm việc', short: 'ngày làm việc' },
  calendar: { label: 'Ngày lịch', short: 'ngày' },
};

export const addDays = (cal: WorkCalendar, from: IsoDate, days: number, type: DayType): IsoDate =>
  days === 0 ? from : type === 'workday' ? addWorkdays(cal, from, days) : addCalendarDays(from, days);

/** Each step's deadline: the previous deadline (the start date for the first) plus the step's norm. */
export function scheduleSteps<S extends { days: number; dayType: DayType }>(cal: WorkCalendar, start: IsoDate, steps: ReadonlyArray<S>): IsoDate[] {
  const out: IsoDate[] = [];
  let at = start;
  for (const s of steps) {
    at = addDays(cal, at, s.days, s.dayType);
    out.push(at);
  }
  return out;
}

/** After step `index` moves to `deadline`, the deadlines of the steps behind it, shifted by their own norms. */
export function cascadeFrom<S extends { days: number; dayType: DayType }>(cal: WorkCalendar, steps: ReadonlyArray<S>, index: number, deadline: IsoDate): IsoDate[] {
  return scheduleSteps(cal, deadline, steps.slice(index + 1));
}

export type PackageState = 'done' | 'overdue' | 'soon' | 'doing' | 'archived';
export const SOON_DAYS = 3;
export const PACKAGE_STATE: Readonly<Record<PackageState, { label: string; tone: Tone }>> = {
  overdue: { label: 'Chậm tiến độ', tone: 'red' },
  soon: { label: 'Sắp đến hạn', tone: 'amber' },
  doing: { label: 'Đang thực hiện', tone: 'blue' },
  done: { label: 'Đã xong', tone: 'emerald' },
  archived: { label: 'Lưu trữ', tone: 'slate' },
};
export const STATE_WEIGHT: Readonly<Record<PackageState, number>> = { overdue: 1, soon: 2, doing: 3, done: 4, archived: 5 };

export type StepState = 'done' | 'overdue' | 'soon' | 'todo';
export function stepState(step: Pick<BidStep, 'completed' | 'deadline'>, today: IsoDate): StepState {
  if (step.completed) return 'done';
  const d = calendarDaysBetween(today, step.deadline);
  if (d < 0) return 'overdue';
  return d <= SOON_DAYS ? 'soon' : 'todo';
}

export interface PackageProgress {
  state: PackageState;
  done: number;
  total: number;
  /** The first open step: what the package is on now. */
  current: BidStep | null;
  overdueSteps: number;
}

/** A package is done when it was closed or every step is; late when an open step is past its deadline. */
export function packageProgress(pkg: Pick<BidPackage, 'completed' | 'archived'>, steps: ReadonlyArray<BidStep>, today: IsoDate): PackageProgress {
  const done = steps.filter((s) => s.completed).length;
  const open = steps.filter((s) => !s.completed);
  const current = open[0] ?? null;
  const overdueSteps = open.filter((s) => s.deadline < today).length;
  const finished = pkg.completed || (steps.length > 0 && open.length === 0);
  const state: PackageState = pkg.archived
    ? 'archived'
    : finished ? 'done'
    : overdueSteps > 0 ? 'overdue'
    : open.some((s) => stepState(s, today) === 'soon') ? 'soon'
    : 'doing';
  return { state, done, total: steps.length, current, overdueSteps };
}

/** "Hôm nay", "Còn 3 ngày", "Trễ 2 ngày". */
export function dueText(deadline: IsoDate, today: IsoDate): string {
  const d = calendarDaysBetween(today, deadline);
  if (d === 0) return 'Hôm nay';
  return d > 0 ? `Còn ${d} ngày` : `Trễ ${-d} ngày`;
}
