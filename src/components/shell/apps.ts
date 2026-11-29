// The platform's application catalogue. The ERP is a set of apps behind one sign-in; each app owns a group of nav
// entries from the feature registry and gets its own sidebar. Strictly three pillars are live: Quản lý đấu thầu
// (`bidding`), Quản lý sự kiện (`events`), and Quản trị hệ thống (`system`).
// Pure data and pure functions, no framework imports, so it is testable with fakes.

import type { IconName } from '@/components/ui/kit.types';
import type { Tone } from '@/core/vocab';
import { activeNav, resolveHref, type ShellModel, type ShellNavItem } from './nav-model';

export interface PlatformAppGroup {
  title: string;
  /** Nav entry ids from the feature manifests, in display order. */
  navIds: ReadonlyArray<string>;
  /** Marks a dedicated Admin-only management section separated visually at the bottom of the app sidebar. */
  admin?: boolean;
}

export interface PlatformApp {
  id: string;
  name: string;
  /** Label under the icon in the top bar. */
  shortName: string;
  description: string;
  icon: IconName;
  /** Colour of the app's icon tile on the home screen. */
  tone: Tone;
  /** Sidebar groups outside any event: entries that work across events. A planned app has none. */
  groups: ReadonlyArray<PlatformAppGroup>;
  /**
   * The sidebar inside one event (/events/<id>/...): entries whose href is of kind 'event'. They are listed here and
   * never in `groups`, so choosing an event is done once, on the list, and every part then works in that event.
   */
  eventGroups?: ReadonlyArray<PlatformAppGroup>;
  /** Not built yet: shown on the home hero as "Sắp có", never in the top bar, the sidebar or the search. */
  planned?: boolean;
  /**
   * Where nav entries no app lists end up, so a new feature entry is never unreachable:
   * 'main' entries go to the app claiming main, 'admin' entries to the app claiming admin.
   */
  claimsUnlisted?: 'main' | 'admin';
}

/** Account-level entries: reached from the user menu, rendered without an app sidebar. */
export const ACCOUNT_NAV_IDS: ReadonlyArray<string> = ['profile'];

export const PLATFORM_APPS: ReadonlyArray<PlatformApp> = [
  {
    id: 'bidding',
    name: 'Quản lý đấu thầu',
    shortName: 'Đấu thầu',
    tone: 'emerald',
    description: 'Nhiệm vụ và gói thầu theo quy trình lựa chọn nhà thầu chuẩn: hạn chót từng bước, biểu mẫu điền sẵn, cảnh báo chậm tiến độ.',
    icon: 'briefcase',
    groups: [
      { title: 'Đấu thầu', navIds: ['bid-board', 'bid-legal'] },
      { title: 'Quản trị đấu thầu', navIds: ['bid-processes', 'bid-admin-legal'], admin: true },
    ],
  },
  {
    id: 'events',
    name: 'Quản lý sự kiện',
    shortName: 'Sự kiện',
    tone: 'blue',
    description: 'Kế hoạch tổ chức, khách mời, hội trường, check-in tại sự kiện và báo cáo tổng kết.',
    icon: 'calendar-check',
    claimsUnlisted: 'main',
    groups: [
      { title: 'Nghiệp vụ', navIds: ['events', 'templates', 'directory'] },
      { title: 'Quản trị sự kiện', navIds: ['admin-halls', 'admin-templates', 'admin-guests', 'admin-quotas', 'admin-integrations'], admin: true },
    ],
    eventGroups: [
      { title: 'Sự kiện', navIds: ['event-overview', 'event-plan'] },
      { title: 'Trước sự kiện', navIds: ['guests', 'reports'] },
      { title: 'Ngày diễn ra', navIds: ['live'] },
    ],
  },
  {
    id: 'system',
    name: 'Quản trị hệ thống',
    shortName: 'Quản trị',
    tone: 'indigo',
    description: 'Tài khoản và phân quyền, tham số dùng chung, sao lưu dữ liệu và nhật ký kiểm toán.',
    icon: 'shield',
    claimsUnlisted: 'admin',
    groups: [
      { title: 'Quản trị', navIds: ['users'] },
      { title: 'Cấu hình chung', navIds: ['admin', 'admin-holidays'] },
      { title: 'Dữ liệu', navIds: ['admin-backups', 'admin-audit'] },
    ],
  },
];

type ResolvedGroup = { title: string; items: ReadonlyArray<ShellNavItem>; admin?: boolean };

/** An app with the nav entries the actor may open, grouped for its sidebar. Empty groups are dropped. */
export interface ResolvedApp {
  app: PlatformApp;
  groups: ReadonlyArray<ResolvedGroup>;
  items: ReadonlyArray<ShellNavItem>;
  /** The sidebar inside one event, and its entries. Empty for an app without events. */
  eventGroups: ReadonlyArray<ResolvedGroup>;
  eventItems: ReadonlyArray<ShellNavItem>;
}

/** Apps not built yet, in catalogue order. */
export function plannedApps(apps: ReadonlyArray<PlatformApp> = PLATFORM_APPS): PlatformApp[] {
  return apps.filter((a) => a.planned);
}

/** Apps the actor can open (at least one visible entry), with their entries. Planned apps never appear here. */
export function resolveApps(model: Pick<ShellModel, 'main' | 'admin'>, apps: ReadonlyArray<PlatformApp> = PLATFORM_APPS): ResolvedApp[] {
  const all = [...model.main, ...model.admin].filter((n) => !ACCOUNT_NAV_IDS.includes(n.id));
  const byId = new Map(all.map((n) => [n.id, n]));
  const listed = new Set(apps.flatMap((a) => [...a.groups, ...(a.eventGroups ?? [])].flatMap((g) => g.navIds)));
  const unlisted = (section: 'main' | 'admin') => (section === 'main' ? model.main : model.admin).filter((n) => !listed.has(n.id) && !ACCOUNT_NAV_IDS.includes(n.id));

  return apps
    .filter((app) => !app.planned)
    .map((app) => {
      const groups = app.groups.map((g, i) => {
        const items = g.navIds.map((id) => byId.get(id)).filter((n): n is ShellNavItem => n !== undefined);
        // Unlisted entries join the claiming app's first group.
        const extra = i === 0 && app.claimsUnlisted ? unlisted(app.claimsUnlisted) : [];
        return { title: g.title, items: [...items, ...extra], ...(g.admin ? { admin: true } : {}) };
      }).filter((g) => g.items.length > 0);
      const eventGroups = (app.eventGroups ?? []).map((g) => ({ title: g.title, items: g.navIds.map((id) => byId.get(id)).filter((n): n is ShellNavItem => n !== undefined), ...(g.admin ? { admin: true } : {}) })).filter((g) => g.items.length > 0);
      return { app, groups, items: groups.flatMap((g) => g.items), eventGroups, eventItems: eventGroups.flatMap((g) => g.items) };
    })
    .filter((r) => r.items.length > 0);
}

/** The app whose entries contain the page, or null on account-level pages and the home screen. */
export function currentApp(apps: ReadonlyArray<ResolvedApp>, pathname: string): ResolvedApp | null {
  if (pathname === '/') return null;
  const go = /^\/go\/([^/]+)/.exec(pathname)?.[1];
  if (go) return apps.find((a) => a.eventItems.some((n) => n.id === go || (n.href.kind === 'event' && n.href.segment === go))) ?? null;
  const all = apps.flatMap((a) => [...a.items, ...a.eventItems]);
  const nav = activeNav(all, pathname);
  return nav ? (apps.find((a) => a.items.includes(nav) || a.eventItems.includes(nav)) ?? null) : null;
}

/** Where an app tile on the home screen leads: its first entry the actor may open. */
export function appHomeHref(app: ResolvedApp): string {
  const first = app.items[0];
  return first ? resolveHref(first.href, first.id, null) : '/';
}
