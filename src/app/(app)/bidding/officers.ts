import type { RequestContext } from '@/core/auth';
import { can } from '@/core/permissions';
import type { Officer } from '@/features/bidding';
import { listProfiles } from '@/features/core/server';

/** Active accounts a manager may put in charge of a package (RLS limits a dept_leader to its department). */
export async function officersFor(ctx: RequestContext, needed: boolean): Promise<Officer[]> {
  if (!needed) return [];
  const profiles = can(ctx.actor, 'core.users.read') ? await listProfiles(ctx) : [ctx.actor.profile];
  return profiles
    .filter((p) => p.status === 'active')
    .map((p) => ({ id: p.id, name: p.fullname || p.email, department: p.department }))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}
