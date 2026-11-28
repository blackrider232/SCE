import { notFound } from 'next/navigation';
import { Button, EmptyState, SectionCard } from '@/components/ui';
import { EventFinderForSegment } from '@/components/shell/event-picker';
import { requestContext } from '@/core/auth/server';
import { formatVNDate } from '@/core/dates';
import { registry } from '@/core/registry';
import { departmentByName } from '@/core/vocab';
import { listEvents } from '@/features/progress/server';

// The sidebar and the search send an event-scoped entry here when no event is open. Which event is the person's call: a
// silent pick of "the nearest upcoming one" opened the wrong event once there were many. `nav` is a nav id or the entry's
// segment (hrefPath), so only entries the manifests declare are ever offered.
function entryOf(nav: string) {
  const entries = [...registry.navFor('main'), ...registry.navFor('admin')];
  const entry = entries.find((e) => e.id === nav && e.href.kind === 'event') ?? entries.find((e) => e.href.kind === 'event' && e.href.segment === nav);
  return entry?.href.kind === 'event' ? { label: entry.label, segment: entry.href.segment } : null;
}

export default async function GoPage({ params }: { params: Promise<{ nav: string }> }) {
  const entry = entryOf((await params).nav);
  if (!entry) notFound();

  const ctx = await requestContext();
  const events = (await listEvents(ctx)).map((e) => ({
    id: e.id,
    name: e.name,
    date: e.eventDate,
    dateLabel: formatVNDate(e.eventDate),
    department: departmentByName(e.department).shortName,
    location: e.location,
  }));

  if (events.length === 0) {
    return (
      <div className="rounded-card border border-line bg-surface shadow-card">
        <EmptyState
          icon="calendar"
          title="Chưa có sự kiện nào"
          text="Mục này làm việc trong một sự kiện. Tạo sự kiện hoặc nhờ quản trị viên cấp quyền xem sự kiện."
          action={<Button href="/events" icon="arrow-left">Về danh sách sự kiện</Button>}
        />
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <SectionCard title={`Chọn sự kiện để mở ${entry.label}`} subtitle="Mục này làm việc trong một sự kiện." icon="calendar-check">
        <EventFinderForSegment events={events} segment={entry.segment} />
      </SectionCard>
    </div>
  );
}
