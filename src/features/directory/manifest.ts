// Pure data, safe to import from the proxy. The owning worker extends it;
// the foundation wrote this first version (nav, permissions, routes, tables).

import { defineFeature } from '@/core/registry';

export const directoryManifest = defineFeature({
  key: 'directory',
  worker: 'M4c',
  permissions: {
    'directory.read': { label: 'Tra cứu CSDL khách mời', scope: 'global', grants: { admin: 'all', leader: 'all', dept_leader: 'all', user: 'all' } },
    'directory.admin': { label: 'Quản trị CSDL khách mời', scope: 'global', grants: { admin: 'all', leader: 'none', dept_leader: 'none', user: 'none' } },
  },
  nav: [
    {
      id: 'directory', section: 'main', order: 25, label: 'Danh bạ khách & DN', icon: 'contact', accent: 'emerald',
      tooltip: 'Tra cứu danh bạ khách mời và doanh nghiệp dùng chung cho các sự kiện',
      href: { kind: 'static', path: '/directory' }, permission: 'directory.read', legacyTabIds: [],
      header: {
        title: 'Danh bạ khách mời & doanh nghiệp',
        subtitle: 'Tra cứu danh bạ dùng chung theo 7 nhóm đối tượng và chọn đưa vào sự kiện.',
        badge: 'Tra cứu',
      },
    },
    {
      id: 'admin-guests', section: 'admin', order: 50, label: 'Quản trị danh bạ', icon: 'contact', accent: 'emerald',
      tooltip: 'Thêm, chỉnh sửa và nhập dữ liệu danh bạ khách mời và doanh nghiệp dùng chung',
      href: { kind: 'static', path: '/admin/directory' }, permission: 'directory.admin', legacyTabIds: ['tab-admin-guests'],
      header: {
        title: 'Quản trị danh bạ khách & DN',
        subtitle: 'Thêm, chỉnh sửa, nhập CSV và quản lý danh bạ khách mời, doanh nghiệp dùng chung.',
        badge: 'Quản trị',
      },
    },
  ],
  subTabs: [],
  // Everyone may open /directory to look people up and copy them into their events; /admin/directory holds
  // editing controls and write commands for directory.admin only.
  routes: [
    { dir: '(app)/directory', permission: 'directory.read' },
    { dir: '(app)/admin/directory', permission: 'directory.admin' },
  ],
  tables: ['sce_tcsk_master_contacts'],
  legacyBlobKeys: ['masterGuestDb'],
});
