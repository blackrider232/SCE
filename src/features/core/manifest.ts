// Pure data, safe to import from the proxy. Read by the registry (sidebar,
// top bar, route guard, legacy tab redirects) and by the permission matrix.

import { defineFeature } from '@/core/registry';

export const coreManifest = defineFeature({
  key: 'core',
  worker: 'foundation',
  permissions: {
    'core.settings.edit': { label: 'Sửa tham số hệ thống', scope: 'global', grants: { admin: 'all', leader: 'none', dept_leader: 'none', user: 'none' } },
    'core.users.read': { label: 'Xem danh sách tài khoản', scope: 'global', grants: { admin: 'all', leader: 'none', dept_leader: 'none', user: 'none' } },
    'core.users.manage': { label: 'Duyệt, khóa, phân quyền, tạo và xóa tài khoản', scope: 'global', grants: { admin: 'all', leader: 'none', dept_leader: 'none', user: 'none' } },
    'core.backups.create': { label: 'Tạo và tải bản sao lưu', scope: 'global', grants: { admin: 'all', leader: 'none', dept_leader: 'none', user: 'none' } },
    'core.backups.restore': { label: 'Khôi phục bản sao lưu', scope: 'global', grants: { admin: 'all', leader: 'none', dept_leader: 'none', user: 'none' }, requiresAal2: true },
    'core.audit.read': { label: 'Xem nhật ký kiểm toán', scope: 'global', grants: { admin: 'all', leader: 'all', dept_leader: 'none', user: 'none' } },
    'core.holidays.edit': { label: 'Quản lý ngày nghỉ lễ', scope: 'global', grants: { admin: 'all', leader: 'none', dept_leader: 'none', user: 'none' } },
    'core.profile.edit': { label: 'Sửa hồ sơ, mật khẩu và xác thực hai lớp của chính mình', scope: 'global', grants: { admin: 'all', leader: 'all', dept_leader: 'all', user: 'all' } },
  },
  nav: [
    {
      id: 'admin', section: 'admin', order: 10, label: 'Đơn vị & phòng ban', icon: 'landmark', accent: 'slate',
      tooltip: 'Tên đơn vị in trên văn bản và cơ cấu phòng ban',
      href: { kind: 'static', path: '/admin/settings' }, permission: 'core.settings.edit', legacyTabIds: ['tab-admin', 'tab-settings', 'tab-module1'],
      header: { title: 'Đơn vị & phòng ban', subtitle: 'Tên đơn vị in ở đầu mọi văn bản, bản in và báo cáo; các phòng ban của Trung tâm.' },
    },
    {
      id: 'admin-quotas', section: 'admin', order: 11, label: 'Định mức & báo cáo', icon: 'settings', accent: 'slate',
      tooltip: 'Ngưỡng báo cáo, thời gian có mặt hiện trường và tỷ lệ khách mời, thẻ đại biểu',
      href: { kind: 'static', path: '/admin/settings/quotas' }, permission: 'core.settings.edit', legacyTabIds: [],
      header: { title: 'Định mức & báo cáo', subtitle: 'Tham số áp dụng cho mọi sự kiện, kể cả sự kiện đã tạo.' },
    },
    {
      id: 'admin-holidays', section: 'admin', order: 12, label: 'Ngày nghỉ lễ', icon: 'calendar', accent: 'slate',
      tooltip: 'Ngày nghỉ lễ và ngày làm bù dùng để tính hạn chót',
      href: { kind: 'static', path: '/admin/settings/holidays' }, permission: 'core.settings.edit', legacyTabIds: [],
      header: { title: 'Ngày nghỉ lễ & làm bù', subtitle: 'Thứ Bảy, Chủ Nhật và các ngày nghỉ ở đây không tính là ngày làm việc khi tính hạn chót.' },
    },
    {
      id: 'admin-integrations', section: 'admin', order: 13, label: 'Hòm thư & Google Form', icon: 'mail', accent: 'slate',
      tooltip: 'Hòm thư Google và Client ID dùng để gửi thư mời, và dịch vụ Apps Script tạo Google Form',
      href: { kind: 'static', path: '/admin/settings/integrations' }, permission: 'core.settings.edit', legacyTabIds: [],
      header: { title: 'Hòm thư & Google Form', subtitle: 'Hòm thư Google gửi thư mời và dịch vụ Apps Script tự động tạo Google Form đăng ký sự kiện.' },
    },
    {
      id: 'admin-backups', section: 'admin', order: 14, label: 'Sao lưu & phục hồi', icon: 'cloud', accent: 'slate',
      tooltip: 'Bản sao lưu dữ liệu và phục hồi',
      href: { kind: 'static', path: '/admin/backups' }, permission: 'core.backups.create', legacyTabIds: [],
      header: { title: 'Sao lưu & phục hồi', subtitle: 'Tạo bản sao lưu toàn bộ dữ liệu, tải về hoặc phục hồi khi cần.' },
    },
    {
      id: 'admin-audit', section: 'admin', order: 15, label: 'Nhật ký kiểm toán', icon: 'file-text', accent: 'slate',
      tooltip: 'Ai đã làm gì, lúc nào',
      href: { kind: 'static', path: '/admin/audit' }, permission: 'core.audit.read', legacyTabIds: [],
      header: { title: 'Nhật ký kiểm toán', subtitle: 'Mọi thao tác ghi dữ liệu trong hệ thống: ai, lúc nào, làm gì.' },
    },
    {
      id: 'users', section: 'admin', order: 20, label: 'Tài khoản', icon: 'user-cog', accent: 'cyan',
      tooltip: 'Tài khoản: tạo lập và phê duyệt tài khoản cán bộ',
      href: { kind: 'static', path: '/admin/users' }, permission: 'core.users.read', legacyTabIds: ['tab-users'],
      header: { title: 'Tài khoản & phân quyền', subtitle: 'Phê duyệt tài khoản cán bộ, gán phòng ban và vai trò.', badge: '4 phòng ban' },
    },
    {
      id: 'profile', section: 'admin', order: 90, label: 'Hồ sơ của tôi', icon: 'shield', accent: 'slate',
      tooltip: 'Hồ sơ của tôi: tên hiển thị, mật khẩu và xác thực hai lớp',
      href: { kind: 'static', path: '/profile' }, permission: 'core.profile.edit', legacyTabIds: [],
      header: { title: 'Hồ sơ cá nhân', subtitle: 'Tên hiển thị, mật khẩu đăng nhập và xác thực hai lớp trên điện thoại của bạn.' },
    },
  ],
  subTabs: [],
  routes: [
    { dir: '(app)/admin/settings', permission: 'core.settings.edit' },
    { dir: '(app)/admin/users', permission: 'core.users.read' },
    { dir: '(app)/admin/backups', permission: 'core.backups.create' },
    { dir: '(app)/admin/audit', permission: 'core.audit.read' },
    { dir: '(app)/profile', permission: 'core.profile.edit' },
  ],
  tables: ['sce_tcsk_profiles', 'sce_tcsk_system_settings', 'sce_tcsk_holidays', 'sce_tcsk_departments', 'sce_tcsk_role_permissions', 'sce_tcsk_backups', 'sce_tcsk_audit_logs', 'sce_tcsk_app_data'],
  legacyBlobKeys: ['systemSettings', 'departments'],
});
