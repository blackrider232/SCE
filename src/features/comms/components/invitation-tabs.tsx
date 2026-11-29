'use client';

import { Button, LinkTabs, Tabs } from '@/components/ui';
import type { EventId } from '@/core/brand';

export type InvitationMode = 'official' | 'email' | 'design';

/**
 * The sub-sections under "Gửi thư mời": Công văn theo mẫu | Gửi email (+ Nhật ký gửi) | Thiết kế thư mời.
 */
export function InvitationTabs({
  eventId,
  active,
  mode = 'email',
  onModeChange,
}: {
  eventId: EventId;
  active: 'compose' | 'log';
  mode?: InvitationMode;
  onModeChange?: (next: InvitationMode) => void;
}) {
  if (active === 'compose' && onModeChange) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs
          variant="segmented"
          value={mode}
          onChange={(v) => onModeChange(v as InvitationMode)}
          items={[
            { id: 'official', label: 'Công văn theo mẫu', icon: 'file-signature' },
            { id: 'email', label: 'Gửi email', icon: 'mail' },
            { id: 'design', label: 'Thiết kế thư mời', icon: 'pencil' },
          ]}
        />
        <Button variant="secondary" icon="clock" href={`/events/${eventId}/invitations/log`}>
          Nhật ký gửi
        </Button>
      </div>
    );
  }

  return (
    <LinkTabs
      label="Thư mời"
      variant="segmented"
      activeId={active === 'log' ? 'log' : mode}
      items={[
        { id: 'official', label: 'Công văn theo mẫu', href: `/events/${eventId}/invitations?mode=official` },
        { id: 'compose', label: 'Gửi email', href: `/events/${eventId}/invitations` },
        { id: 'design', label: 'Thiết kế thư mời', href: `/events/${eventId}/invitations?mode=design` },
        { id: 'log', label: 'Nhật ký gửi', href: `/events/${eventId}/invitations/log` },
      ]}
    />
  );
}
