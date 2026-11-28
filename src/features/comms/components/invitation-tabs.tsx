'use client';

import { LinkTabs } from '@/components/ui';
import type { EventId } from '@/core/brand';

/**
 * The third level under "Gửi thư mời": the same segmented tabs as everywhere, outside the event card, so they read as
 * part of this page and not as another row of the event's sub-tabs (which sit inside the card).
 */
export function InvitationTabs({ eventId, active }: { eventId: EventId; active: 'compose' | 'log' }) {
  return (
    <LinkTabs
      label="Thư mời"
      variant="segmented"
      activeId={active}
      items={[
        { id: 'compose', label: 'Soạn và gửi', href: `/events/${eventId}/invitations` },
        { id: 'log', label: 'Nhật ký gửi', href: `/events/${eventId}/invitations/log` },
      ]}
    />
  );
}
