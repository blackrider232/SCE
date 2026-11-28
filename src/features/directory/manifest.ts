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
      id: 'admin-guests', section: 'admin', order: 50, label: 'Danh bạ khách & DN', icon: 'contact', accent: 'emerald',
      tooltip: 'Danh bạ khách mời và doanh nghiệp dùng chung cho mọi sự kiện',
      href: { kind: 'static', path: '/admin/directory' }, permission: 'directory.read', legacyTabIds: ['tab-admin-guests'],
      header: {
        title: 'Danh bạ khách mời & doanh nghiệp',
        subtitle: 'Danh bạ dùng chung theo 5 nhóm khách, để tra cứu và gợi ý khi lập danh sách khách mời.',
        badge: 'Danh bạ dùng chung',
      },
    },
  ],
  subTabs: [],
  // Everyone may open the list to look people up and copy them into their events; the editing controls and every
  // write command are directory.admin only (the screen hides them, the commands refuse them).
  routes: [{ dir: '(app)/admin/directory', permission: 'directory.read' }],
  tables: ['sce_tcsk_master_contacts'],
  legacyBlobKeys: ['masterGuestDb'],
});
