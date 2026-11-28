// What the platform home shows from progress: the actor's upcoming events and the steps that need action
// (late, or due within a week), across every event they can see; for a chuyên viên, only the steps assigned to
// them. Plain data; the shell renders it.

import type { RequestContext } from '@/core/auth';
import type { IsoDate } from '@/core/brand';
import { calendarDaysBetween, todayVN } from '@/core/dates';
import { can } from '@/core/permissions';
import { canCompleteStep, ownStepsOnly } from '../domain/access';
import { deadlineOf } from '../domain/schedule';
import { listEventPlans } from './reads';

export interface HomeDigest {
  upcoming: ReadonlyArray<{ id: string; name: string; date: IsoDate; time: string; location: string; department: string; days: number }>;
  /** canComplete: the actor may tick the step off here (canCompleteStep, as progress.setStepDone checks). */
  tasks: ReadonlyArray<{ eventId: string; eventName: string; stepId: string; title: string; deadline: IsoDate; days: number; assignee: string; canComplete: boolean }>;
  /** Totals before the lists are cut to their display length. */
  upcomingTotal: number;
  overdueTotal: number;
  dueSoonTotal: number;
}

const EMPTY: HomeDigest = { upcoming: [], tasks: [], upcomingTotal: 0, overdueTotal: 0, dueSoonTotal: 0 };
const DUE_SOON_DAYS = 7;

export async function homeDigest(ctx: RequestContext, limit = 6): Promise<HomeDigest> {
  if (!can(ctx.actor, 'progress.read')) return EMPTY;
  const plans = await listEventPlans(ctx);
  const today = todayVN(ctx.now);
  const mine = ownStepsOnly(ctx.actor);

  const upcoming = plans
    .map(({ event }) => ({ event, days: calendarDaysBetween(today, event.eventDate) }))
    .filter((r) => r.days >= 0)
    .sort((a, b) => a.days - b.days || a.event.eventTime.localeCompare(b.event.eventTime));

  const tasks = plans
    .flatMap(({ event, groups }) => groups.flatMap((g) => g.steps.map((step) => ({ event, step, deadline: deadlineOf(ctx.calendar, event.eventDate, step) }))))
    .filter((r) => !r.step.completedAt && (!mine || r.step.assigneeUserId === ctx.actor.profile.id))
    .map((r) => ({ ...r, days: calendarDaysBetween(today, r.deadline) }))
    .filter((r) => r.days <= DUE_SOON_DAYS)
    .sort((a, b) => a.days - b.days);

  return {
    upcoming: upcoming.slice(0, limit).map(({ event, days }) => ({
      id: event.id, name: event.name, date: event.eventDate, time: event.eventTime, location: event.location, department: event.department, days,
    })),
    tasks: tasks.slice(0, limit).map(({ event, step, deadline, days }) => ({
      eventId: event.id, eventName: event.name, stepId: step.id, title: step.name, deadline, days, assignee: step.assignee,
      canComplete: canCompleteStep(ctx.actor, event, step),
    })),
    upcomingTotal: upcoming.length,
    overdueTotal: tasks.filter((t) => t.days < 0).length,
    dueSoonTotal: tasks.filter((t) => t.days >= 0).length,
  };
}
