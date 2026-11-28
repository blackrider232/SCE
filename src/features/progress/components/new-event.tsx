'use client';

import { useRouter } from 'next/navigation';
import { SectionCard } from '@/components/ui';
import type { IsoDate } from '@/core/brand';
import type { DepartmentName } from '@/core/vocab';
import { EventForm } from './event-form';

export function NewEvent({ departments, today }: { departments: ReadonlyArray<DepartmentName>; today: IsoDate }) {
  const router = useRouter();
  return (
    <div className="max-w-3xl">
      <SectionCard title="Tạo sự kiện mới" subtitle="Sau khi tạo, kế hoạch của sự kiện mở ra để phân công và theo dõi bước việc.">
        <EventForm departments={departments} today={today} cancelHref="/events" onDone={(id) => router.push(`/events/${id}/plan`)} />
      </SectionCard>
    </div>
  );
}
