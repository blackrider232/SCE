import { describe, expect, it } from 'vitest';
import type { EventId, GroupId, Instant, IsoDate, StepId, Version } from '@/core/brand';
import { buildWorkCalendar } from '@/core/dates';
import type { EventPlan, Step } from '../contract';
import { defaultOpenGroups, shortDate, stepFilterCounts, stepMatches } from '../domain/plan-filter';
import { deadlineStatus } from '../domain/schedule';

const today = '2026-11-04' as IsoDate;
const T0 = '2026-11-20' as IsoDate;
const cal = buildWorkCalendar([]);
const at = '2026-11-01T00:00:00.000Z' as Instant;
let n = 0;
const uuid = (p: string) => `${p}0000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

/** A calendar-day step due `before` days before T0 (2026-11-20). */
const step = (before: number, done = false): Step => ({
  id: uuid('a') as StepId, eventId: '' as EventId, groupId: '' as GroupId, name: `T-${before}`, requirement: '', offsetDays: before, dayType: 'calendar',
  targetPhase: 'before', completedAt: done ? at : null, completedBy: null, assigneeUserId: null, assignee: '', templateKey: '', subTasks: [], links: [], sort: 0, version: 1 as Version,
});
const group = (steps: Step[]): EventPlan['groups'][number] => ({ id: uuid('b') as GroupId, eventId: '' as EventId, phase: 'phase_prepare', name: 'Nhóm', leadPerson: '', note: '', sort: 0, version: 1 as Version, steps });

describe('the plan step filter', () => {
  // T-20 is 31/10 (late 4 days), T-16 is 04/11 (today), T-9 is 11/11 (7 days), T-8 is 12/11 (8 days).
  const late = step(20), dueToday = step(16), inWeek = step(9), later = step(8), done = step(20, true);
  const all = [late, dueToday, inWeek, later, done];
  const match = (f: Parameters<typeof stepMatches>[0]) => all.filter((s) => stepMatches(f, cal, T0, s, today)).map((s) => s.id);

  it('splits open steps into late and due within 7 calendar days, today included', () => {
    expect(match('overdue')).toEqual([late.id]);
    expect(match('due_week')).toEqual([dueToday.id, inWeek.id]);
    expect(match('open')).toEqual([late.id, dueToday.id, inWeek.id, later.id]);
    expect(match('done')).toEqual([done.id]);
    expect(match('all')).toHaveLength(5);
  });

  it('counts the tabs on the same basis as the list', () => {
    const plan = { event: { eventDate: T0 }, groups: [group(all)] } as unknown as EventPlan;
    expect(stepFilterCounts(cal, plan, today)).toEqual({ all: 5, overdue: 1, due_week: 2, open: 4, done: 1 });
  });
});

describe('groups open by default', () => {
  it('opens groups with late or soon-due steps and keeps fully done groups shut', () => {
    const urgent = group([step(20)]), calm = group([step(2)]), finished = group([step(20, true)]);
    expect(defaultOpenGroups(cal, T0, [finished, calm, urgent], today)).toEqual([urgent.id]);
  });
  it('opens the first group with open steps when nothing is urgent', () => {
    const finished = group([step(20, true)]), calm = group([step(2)]);
    expect(defaultOpenGroups(cal, T0, [finished, calm], today)).toEqual([calm.id]);
  });
});

describe('deadline words', () => {
  it('uses one vocabulary: Quá hạn N ngày, Hạn hôm nay, còn N ngày', () => {
    expect(deadlineStatus('overdue', -2)).toEqual({ text: 'Quá hạn 2 ngày', tone: 'danger' });
    expect(deadlineStatus('due_soon', 0)).toEqual({ text: 'Hạn hôm nay', tone: 'warning' });
    expect(deadlineStatus('due_soon', 2)).toEqual({ text: 'còn 2 ngày', tone: 'warning' });
    expect(deadlineStatus('upcoming', 7)).toEqual({ text: 'còn 7 ngày', tone: 'muted' });
  });
  it('always formats as dd/mm/yyyy regardless of year', () => {
    expect(shortDate('2026-11-13' as IsoDate, today)).toBe('13/11/2026');
    expect(shortDate('2027-01-05' as IsoDate, today)).toBe('05/01/2027');
  });
});
