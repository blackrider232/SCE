// Pure data, safe to import from the proxy. The owning worker extends it;
// the foundation wrote this first version (nav, permissions, routes, tables).

import { defineFeature } from '@/core/registry';

export const guestsManifest = defineFeature({
  key: 'guests',
  worker: 'M4a',
  permissions: {
    'guests.read': { label: 'Xem khách mời', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
    'guests.write': { label: 'Cập nhật khách mời', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
  },
  nav: [
    {
      id: 'guests', section: 'main', order: 30, label: 'Khách mời', icon: 'users', accent: 'amber',
      href: { kind: 'event', segment: 'guests' }, permission: 'guests.read', legacyTabIds: ['tab-guests', 'tab-module4'],
      header: {
        title: 'Khách mời',
        subtitle: 'Danh sách khách mời, thư mời và phản hồi, sơ đồ chỗ ngồi, biển tên và thẻ đại biểu.',
        badge: 'Hội trường & VIP',
      },
    },
  ],
  subTabs: [
    { parentNav: 'guests', id: 'guest-list', order: 10, label: 'Danh sách khách mời', href: { kind: 'event', segment: 'guests' }, permission: 'guests.read' },
  ],
  routes: [
    { dir: '(app)/events/[eventId]/guests', permission: 'guests.read' },
    { dir: '(print)/events/[eventId]/guests', permission: 'guests.read' },
  ],
  tables: ['sce_tcsk_guests'],
  legacyBlobKeys: ['eventGuests'],
});
