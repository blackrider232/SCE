// Who may do what on an event and its steps, read from the permission matrix. The commands, the plan screens and the
// home digest all ask here, so the rule for a chuyên viên (grant `assigned`) lives once.

import type { Actor } from '@/core/auth';
import type { UserId } from '@/core/brand';
import { can, grantOf, permissionMatrix, type ScopedResource } from '@/core/permissions';
import type { SceEvent, Step } from '../contract';

/** What can() needs to decide any event permission. */
export const eventScope = (event: Pick<SceEvent, 'department' | 'supportingDepartments' | 'members'>): ScopedResource => ({
  departments: [event.department, ...event.supportingDepartments],
  members: event.members,
});

/** tcsk.is_event_member: the creator and every account a step names, once each. */
export const eventMembers = (createdBy: UserId | null, steps: ReadonlyArray<Pick<Step, 'assigneeUserId'>>): UserId[] => [
  ...new Set([createdBy, ...steps.map((s) => s.assigneeUserId)].filter((id) => id !== null)),
];

/** An `assigned` grant on progress.write: the actor works inside the event but owns only the steps named for them. */
export function ownStepsOnly(actor: Actor): boolean {
  const def = permissionMatrix().get('progress.write');
  return def !== undefined && grantOf(actor, def) === 'assigned';
}

/** Ticking a step off or back: progress.write on the event, and under an `assigned` grant only the actor's own step. */
export const canCompleteStep = (actor: Actor, event: Parameters<typeof eventScope>[0], step: Pick<Step, 'assigneeUserId'>): boolean =>
  can(actor, 'progress.write', eventScope(event)) && (!ownStepsOnly(actor) || step.assigneeUserId === actor.profile.id);

/** Choosing a step's account: progress.write on the event by department or for all, never under `assigned`. */
export const canAssignSteps = (actor: Actor, event: Parameters<typeof eventScope>[0]): boolean =>
  can(actor, 'progress.write', eventScope(event)) && !ownStepsOnly(actor);
