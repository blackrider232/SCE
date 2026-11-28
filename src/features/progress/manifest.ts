// Pure data, safe to import from the proxy. The owning worker extends it;
// the foundation wrote this first version (nav, permissions, routes, tables).

import { defineFeature } from '@/core/registry';

export const progressManifest = defineFeature({
  key: 'progress',
  worker: 'M2',
  permissions: {
    'progress.read': { label: 'Xem tiến độ sự kiện', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
    'progress.write': { label: 'Cập nhật sự kiện và bước việc', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
    'progress.create': { label: 'Tạo sự kiện mới', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'assigned' } },
    'progress.delete': { label: 'Xóa sự kiện', scope: 'event', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'none' } },
  },
  nav: [
    {
      id: 'events', section: 'main', order: 10, label: 'Sự kiện & tiến độ', icon: 'calendar-check', accent: 'blue',
      href: { kind: 'static', path: '/events' }, permission: 'progress.read', legacyTabIds: ['tab-events', 'tab-module2'],
      header: { title: 'Sự kiện & tiến độ', subtitle: 'Danh sách sự kiện, kế hoạch công việc và tiến độ thực hiện.' },
    },
    // Inside one event (the event sidebar): its overview and its task plan.
    {
      id: 'event-overview', section: 'main', order: 11, label: 'Tổng quan', icon: 'layout-grid', accent: 'blue',
      href: { kind: 'event', segment: 'overview' }, permission: 'progress.read', legacyTabIds: [],
      header: { title: 'Tổng quan sự kiện', subtitle: '' },
    },
    {
      id: 'event-plan', section: 'main', order: 12, label: 'Kế hoạch', tooltip: 'Kế hoạch công việc của sự kiện', icon: 'list-check', accent: 'blue',
      href: { kind: 'event', segment: 'plan' }, permission: 'progress.read', legacyTabIds: [],
      header: { title: 'Kế hoạch công việc', subtitle: '' },
    },
  ],
  subTabs: [],
  routes: [
    { dir: '(app)/events', permission: 'progress.read' },
    { dir: '(app)/events/new', permission: 'progress.create' },
    { dir: '(app)/events/[eventId]/overview', permission: 'progress.read' },
    { dir: '(app)/events/[eventId]/plan', permission: 'progress.read' },
    { dir: '(print)/events/[eventId]/plan', permission: 'progress.read' },
    { dir: '(print)/events/summary', permission: 'progress.read' },
  ],
  tables: ['sce_tcsk_events', 'sce_tcsk_task_groups', 'sce_tcsk_steps'],
  legacyBlobKeys: ['events', 'programs'],
});
