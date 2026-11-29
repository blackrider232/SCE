// Pure data, safe to import from the proxy. Feature `bidding` (M9): the "Quản lý đấu thầu" app. Missions (nhiệm vụ
// chính) hold bidding packages (nhiệm vụ cụ thể, gói thầu); a package runs a standard procurement process whose steps
// get deadlines in working or calendar days from its start date. Process templates and the legal library are shared.

import { defineFeature } from '@/core/registry';

export const biddingManifest = defineFeature({
  key: 'bidding',
  worker: 'M9',
  permissions: {
    'bidding.read': { label: 'Truy cập phân hệ quản lý đấu thầu', scope: 'global', grants: { admin: 'all', leader: 'all', dept_leader: 'all', user: 'all' } },
    'bidding.view': { label: 'Xem nhiệm vụ, gói thầu theo phạm vi vai trò', scope: 'global', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'none' } },
    'bidding.work': { label: 'Tạo nhiệm vụ hoặc cập nhật gói thầu do mình phụ trách', scope: 'global', grants: { admin: 'all', leader: 'none', dept_leader: 'none', user: 'all' } },
    'bidding.manage': { label: 'Quản lý mọi nhiệm vụ, gói thầu và phân công chuyên viên', scope: 'global', grants: { admin: 'all', leader: 'none', dept_leader: 'none', user: 'none' } },
    'bidding.templates': { label: 'Quản trị quy trình mẫu, biểu mẫu công đoạn và văn bản pháp lý', scope: 'global', grants: { admin: 'all', leader: 'none', dept_leader: 'none', user: 'none' } },
    'bidding.activity.read': { label: 'Xem nhật ký gói thầu trong phạm vi vai trò', scope: 'global', grants: { admin: 'all', leader: 'all', dept_leader: 'department', user: 'none' } },
  },
  nav: [
    {
      id: 'bid-board', section: 'main', order: 400, label: 'Nhiệm vụ & gói thầu', icon: 'briefcase', accent: 'emerald',
      tooltip: 'Nhiệm vụ đấu thầu, gói thầu và tiến độ từng bước',
      href: { kind: 'static', path: '/bidding' }, permission: 'bidding.read', legacyTabIds: [],
      header: { title: 'Nhiệm vụ & gói thầu', subtitle: 'Theo dõi gói thầu theo quy trình chuẩn, hạn chót từng bước và cảnh báo chậm tiến độ.' },
    },
    {
      id: 'bid-processes', section: 'admin', order: 410, label: 'Quy trình mẫu', icon: 'layers', accent: 'emerald',
      tooltip: 'Quy trình đấu thầu mẫu và biểu mẫu từng công đoạn',
      href: { kind: 'static', path: '/bidding/processes' }, permission: 'bidding.templates', legacyTabIds: [],
      header: { title: 'Quy trình mẫu', subtitle: 'Các bước chuẩn của từng hình thức lựa chọn nhà thầu, số ngày định mức và biểu mẫu công đoạn.' },
    },
    {
      id: 'bid-legal', section: 'main', order: 420, label: 'Văn bản pháp lý', icon: 'landmark', accent: 'emerald',
      tooltip: 'Căn cứ pháp lý và văn bản tham khảo về đấu thầu',
      href: { kind: 'static', path: '/bidding/legal' }, permission: 'bidding.read', legacyTabIds: [],
      header: { title: 'Văn bản pháp lý', subtitle: 'Luật, nghị định, thông tư và văn bản của Thành phố về đấu thầu, mua sắm.' },
    },
    {
      id: 'bid-admin-legal', section: 'admin', order: 425, label: 'Quản trị văn bản pháp lý', icon: 'landmark', accent: 'emerald',
      tooltip: 'Thêm, sửa, xóa căn cứ và văn bản pháp lý về đấu thầu',
      href: { kind: 'static', path: '/bidding/admin/legal' }, permission: 'bidding.templates', legacyTabIds: [],
      header: { title: 'Quản trị văn bản pháp lý', subtitle: 'Thêm, cập nhật và quản lý danh mục căn cứ pháp lý về đấu thầu, mua sắm.' },
    },
  ],
  subTabs: [],
  routes: [
    { dir: '(app)/bidding', permission: 'bidding.read' },
    { dir: '(app)/bidding/processes', permission: 'bidding.templates' },
    { dir: '(app)/bidding/admin/legal', permission: 'bidding.templates' },
    { dir: '(print)/bidding', permission: 'bidding.read' },
  ],
  tables: ['sce_tcsk_bid_missions', 'sce_tcsk_bid_packages', 'sce_tcsk_bid_steps', 'sce_tcsk_bid_activity', 'sce_tcsk_bid_processes', 'sce_tcsk_bid_legal_docs'],
  legacyBlobKeys: [],
});
