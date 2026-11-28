// Pure data, safe to import from the proxy. The owning worker extends it;
// the foundation wrote this first version (nav, permissions, routes, tables).

import { defineFeature } from '@/core/registry';

export const liveManifest = defineFeature({
  key: 'live',
  worker: 'M5',
  permissions: {
    'live.read': { label: 'Xem tác nghiệp hiện trường', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
    'live.checkin': { label: 'Check-in đại biểu', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
    'live.manage': { label: 'Phân công trực, xử lý sự cố', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
  },
  nav: [
    {
      id: 'live', section: 'main', order: 50, label: 'Điều hành ngày sự kiện', icon: 'smartphone', accent: 'teal',
      href: { kind: 'event', segment: 'live' }, permission: 'live.read', legacyTabIds: ['tab-live', 'tab-module5'],
      header: {
        title: 'Điều hành ngày sự kiện',
        subtitle: 'Check-in khách mời, ca trực, xử lý sự cố và giám sát chỗ ngồi trong ngày diễn ra.',
        badge: 'Hiện trường từ T0 - 2h',
      },
    },
  ],
  subTabs: [
    { parentNav: 'live', id: 'checkin', order: 10, label: 'Check-in', href: { kind: 'event', segment: 'live' }, permission: 'live.read' },
    { parentNav: 'live', id: 'duty', order: 20, label: 'Ca trực', href: { kind: 'event', segment: 'live/duty' }, permission: 'live.read' },
    { parentNav: 'live', id: 'incidents', order: 30, label: 'Sự cố', href: { kind: 'event', segment: 'live/incidents' }, permission: 'live.read' },
    { parentNav: 'live', id: 'monitor', order: 40, label: 'Giám sát chỗ ngồi', href: { kind: 'event', segment: 'live/monitor' }, permission: 'live.read' },
  ],
  routes: [
    { dir: '(app)/events/[eventId]/live', permission: 'live.read' },
    { dir: '(print)/events/[eventId]/live', permission: 'live.read' },
  ],
  tables: ['sce_tcsk_checkins', 'sce_tcsk_checkin_undo_tokens', 'sce_tcsk_duty_staff', 'sce_tcsk_incidents'],
  // Check-in fields of eventGuests move to sce_tcsk_checkins.
  legacyBlobKeys: ['eventDutyRoster', 'eventIncidents', 'eventGuests'],
});
