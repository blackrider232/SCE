// What the plan screens need besides the plans: per-event permissions (UI
// hiding only; the commands and RLS decide), the accounts a step can be
// assigned to, and the departments the actor may create events for.

import type { RequestContext } from '@/core/auth';
import { todayVN } from '@/core/dates';
import { can } from '@/core/permissions';
import type { EventLinkedBidPackage, LinkableBidMission } from '@/features/bidding';
import type { EventPlan } from '../contract';
import type { PlanScreenData } from '../components/plan-context';
import { canAssignSteps, canCompleteStep, eventScope } from '../domain/access';
import { CHAIR_DEPARTMENTS } from '../domain/schemas';

export async function screenData(
  ctx: RequestContext,
  plans: ReadonlyArray<EventPlan>,
  templates: PlanScreenData['templates'],
  hallTemplates: PlanScreenData['hallTemplates'] = [],
  bidding?: {
    linkedBidPackages: ReadonlyArray<EventLinkedBidPackage>;
    linkableBidMissions: ReadonlyArray<LinkableBidMission>;
  },
): Promise<PlanScreenData> {
  const { actor } = ctx;
  const perms = Object.fromEntries(plans.map(({ event, groups }) => {
    const lead = { departments: [event.department], members: event.members };
    return [event.id, {
      write: can(actor, 'progress.write', eventScope(event)),
      edit: can(actor, 'progress.write', lead),
      remove: can(actor, 'progress.delete', lead),
      assign: canAssignSteps(actor, event),
      completable: groups.flatMap((g) => g.steps).filter((s) => canCompleteStep(actor, event, s)).map((s) => s.id),
    }];
  }));
  const assignable = plans.filter(({ event }) => perms[event.id]?.assign).map(({ event }) => event.id);
  const officers = assignable.length > 0 ? await ctx.db.rpc('sce_tcsk_event_officers', { eventIds: assignable }) : [];
  return {
    plans,
    today: todayVN(ctx.now),
    perms,
    officers: [...officers].sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    // The creator becomes a member, which is all an `assigned` grant adds to the department rule.
    createDepartments: CHAIR_DEPARTMENTS.filter((d) => can(actor, 'progress.create', { departments: [d], members: [actor.profile.id] })),
    templates,
    hallTemplates,
    ...(bidding ? { linkedBidPackages: bidding.linkedBidPackages, linkableBidMissions: bidding.linkableBidMissions } : {}),
  };
}
