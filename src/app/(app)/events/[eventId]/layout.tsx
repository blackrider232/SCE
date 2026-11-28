import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { EventSubTabs } from '@/components/shell/app-shell';
import { EventHeader } from '@/components/shell/event-header';
import { EventPicker } from '@/components/shell/event-picker';
import { renderEventActions } from '@/components/shell/load-shell';
import { requestContext } from '@/core/auth/server';
import { parseUuid } from '@/core/brand';
import { formatVNDate } from '@/core/dates';
import { departmentByName } from '@/core/vocab';
import { listEvents, readEvent } from '@/features/progress/server';

// Every /events/<id>/* page: the event or a 404 (absent, deleted or not visible to this actor read the same),
// then its header, the features' eventActions and the active entry's sub-tabs. The event picker ("Chuyển sự kiện",
// Ctrl K) is rendered here, with every event the actor can see, and opened from the event sidebar.
export default async function EventLayout({ children, params }: { children: ReactNode; params: Promise<{ eventId: string }> }) {
  const id = parseUuid<'Event'>((await params).eventId);
  const ctx = await requestContext();
  const event = id ? await readEvent(ctx, id) : null;
  if (!event) notFound();

  const pickable = (await listEvents(ctx)).map((e) => ({
    id: e.id,
    name: e.name,
    date: e.eventDate,
    dateLabel: formatVNDate(e.eventDate),
    department: departmentByName(e.department).shortName,
    location: e.location,
  }));

  return (
    <div className="space-y-2.5">
      <EventHeader
        title={event.name}
        meta={[`${formatVNDate(event.eventDate, { weekday: true })}, ${event.eventTime}`, event.location, event.department].filter(Boolean)}
        actions={renderEventActions(ctx, event.id)}
        tabs={<EventSubTabs eventName={event.name} />}
      />
      {children}
      <EventPicker events={pickable} currentId={event.id} />
    </div>
  );
}
