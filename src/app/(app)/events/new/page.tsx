import { redirect } from 'next/navigation';
import { requestContext } from '@/core/auth/server';
import { can } from '@/core/permissions';
import { DEPARTMENTS, type DepartmentName } from '@/core/vocab';
import { listProfiles } from '@/features/core/server';
import { NewEvent, type Officer } from '@/features/progress';
import { listEvents, ownStepsOnly, screenData } from '@/features/progress/server';
import { listTemplates } from '@/features/templates/server';
import { listHallTemplates } from '@/features/venue/server';

const CHAIR_DEPTS = new Set<DepartmentName>(DEPARTMENTS.filter((d) => d.canChairEvents).map((d) => d.name));

export default async function NewEventPage() {
  const ctx = await requestContext();
  const canAssign = !ownStepsOnly(ctx.actor);
  const loadOfficers = async (): Promise<Officer[]> => {
    if (!canAssign) return [];
    const byId = new Map<string, Officer>();
    if (can(ctx.actor, 'core.users.read')) {
      for (const p of await listProfiles(ctx)) {
        if (p.status === 'active' && p.department !== null && CHAIR_DEPTS.has(p.department)) {
          byId.set(p.id, { id: p.id, name: p.fullname || p.email, department: p.department });
        }
      }
    } else {
      const events = can(ctx.actor, 'progress.read') ? await listEvents(ctx) : [];
      if (events.length > 0) {
        for (const o of await ctx.db.rpc('sce_tcsk_event_officers', { eventIds: events.map((e) => e.id) })) byId.set(o.id, o);
      }
      const self = ctx.actor.profile;
      if (self.status === 'active' && self.department !== null && CHAIR_DEPTS.has(self.department)) {
        byId.set(self.id, { id: self.id, name: self.fullname || self.email, department: self.department });
      }
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  };
  const [halls, officers, templates] = await Promise.all([
    listHallTemplates(ctx).then((hs) => hs.map(({ id, name, location }) => ({ id, name, location })), () => []),
    loadOfficers(),
    can(ctx.actor, 'templates.read')
      ? listTemplates(ctx).then((ts) => ts.map(({ id, code, title, origin }) => ({ id, code, title, origin })))
      : Promise.resolve([]),
  ]);
  const { createDepartments, today, hallTemplates } = await screenData(ctx, [], templates, halls);
  if (createDepartments.length === 0) redirect('/events?denied=1');
  return (
    <NewEvent
      departments={createDepartments}
      hallTemplates={hallTemplates}
      officers={officers}
      canAssign={canAssign}
      templates={templates}
      today={today}
    />
  );
}
