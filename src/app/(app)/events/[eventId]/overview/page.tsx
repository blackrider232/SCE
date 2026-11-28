import { notFound } from 'next/navigation';
import { requestContext } from '@/core/auth/server';
import { parseUuid } from '@/core/brand';
import { can } from '@/core/permissions';
import { guestKpis } from '@/features/guests';
import { readRoster } from '@/features/guests/server';
import { EventOverview, type OverviewGuests } from '@/features/progress';
import { readEventPlan, screenData } from '@/features/progress/server';
import { listTemplates } from '@/features/templates/server';
import { listHallTemplates } from '@/features/venue/server';

// An event's own page: progress and what is late from the plan, guest and seat figures from the guest roster. The roster
// is read only for an actor who may read guests; without it the overview shows the plan alone.
export default async function EventOverviewPage({ params }: { params: Promise<{ eventId: string }> }) {
  const id = parseUuid<'Event'>((await params).eventId);
  const ctx = await requestContext();
  const plan = id ? await readEventPlan(ctx, id) : null;
  if (!plan) notFound();

  let guests: OverviewGuests | null = null;
  if (can(ctx.actor, 'guests.read')) {
    const k = guestKpis(await readRoster(ctx, plan.event.id), plan.event.targetGuests);
    guests = { total: k.total, target: k.target, attending: k.attending, pending: k.pending, seated: k.seated };
  }
  const [templates, halls] = await Promise.all([
    listTemplates(ctx),
    listHallTemplates(ctx).then((hs) => hs.map(({ id: hid, name, location }) => ({ id: hid, name, location })), () => []),
  ]);
  return <EventOverview data={await screenData(ctx, [plan], templates, halls)} guests={guests} />;
}
