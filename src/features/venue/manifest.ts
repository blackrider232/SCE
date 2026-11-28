// Pure data, safe to import from the proxy. The owning worker extends it;
// the foundation wrote this first version (nav, permissions, routes, tables).

import { defineFeature } from '@/core/registry';

export const venueManifest = defineFeature({
  key: 'venue',
  worker: 'M4b',
  permissions: {
    'venue.seating.read': { label: 'Xem sơ đồ chỗ ngồi', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
    'venue.seating.write': { label: 'Xếp chỗ ngồi', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
    'venue.booths.read': { label: 'Xem gian hàng', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
    'venue.booths.write': { label: 'Cập nhật gian hàng và ca trực', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
    'venue.halls.read': { label: 'Xem danh mục hội trường', scope: 'global', grants: { admin: 'all', leader: 'all', dept_leader: 'all', user: 'all' } },
    'venue.halls.admin': { label: 'Quản trị hội trường mẫu', scope: 'global', grants: { admin: 'all', leader: 'none', dept_leader: 'none', user: 'none' } },
  },
  nav: [
    {
      id: 'booths', section: 'main', order: 40, label: 'Gian hàng hội chợ', icon: 'store', accent: 'emerald',
      href: { kind: 'event', segment: 'booths' }, permission: 'venue.booths.read', legacyTabIds: ['tab-booths'],
      header: {
        title: 'Quản lý gian hàng hội chợ',
        subtitle: 'Mặt bằng gian hàng 3 m x 3 m, doanh nghiệp tham gia, kinh phí hỗ trợ và lịch trực cán bộ.',
        badge: 'Hội chợ triển lãm',
      },
    },
    {
      id: 'admin-halls', section: 'admin', order: 40, label: 'Hội trường mẫu', icon: 'building', accent: 'indigo',
      tooltip: 'Hội trường mẫu: phân khu và sơ đồ chỗ ngồi dùng lại cho các sự kiện',
      href: { kind: 'static', path: '/admin/halls' }, permission: 'venue.halls.admin', legacyTabIds: ['tab-admin-halls'],
      header: { title: 'Hội trường mẫu', subtitle: 'Danh mục hội trường, phân khu và sơ đồ chỗ ngồi dùng lại cho các sự kiện.', badge: 'Mẫu hội trường' },
    },
  ],
  subTabs: [
    { parentNav: 'guests', id: 'seating', order: 40, label: 'Sơ đồ chỗ ngồi', href: { kind: 'event', segment: 'seating' }, permission: 'venue.seating.read' },
    // Real routes for the three booth views; the legacy switcher looked up ids that did not exist (m4b BUG-38).
    { parentNav: 'booths', id: 'booth-floorplan', order: 10, label: 'Mặt bằng', href: { kind: 'event', segment: 'booths' }, permission: 'venue.booths.read' },
    { parentNav: 'booths', id: 'booth-list', order: 20, label: 'Doanh nghiệp tham gia', href: { kind: 'event', segment: 'booths/list' }, permission: 'venue.booths.read' },
    { parentNav: 'booths', id: 'booth-schedule', order: 30, label: 'Lịch trực', href: { kind: 'event', segment: 'booths/schedule' }, permission: 'venue.booths.read' },
  ],
  routes: [
    { dir: '(app)/events/[eventId]/seating', permission: 'venue.seating.read' },
    { dir: '(app)/events/[eventId]/booths', permission: 'venue.booths.read' },
    { dir: '(app)/admin/halls', permission: 'venue.halls.admin' },
    { dir: '(print)/events/[eventId]/seating', permission: 'venue.seating.read' },
    { dir: '(print)/events/[eventId]/booths', permission: 'venue.booths.read' },
  ],
  tables: ['sce_tcsk_hall_templates', 'sce_tcsk_event_halls', 'sce_tcsk_seat_assignments', 'sce_tcsk_booths', 'sce_tcsk_booth_shifts'],
  legacyBlobKeys: ['hallTemplates', 'eventHallConfig', 'eventSeating', 'eventBooths'],
});
