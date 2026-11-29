import { describe, expect, it } from 'vitest';
import { registry } from '@/core/registry';
import { ACCOUNT_NAV_IDS, PLATFORM_APPS, appHomeHref, currentApp, plannedApps, resolveApps, type PlatformApp } from '../apps';
import type { ShellNavItem } from '../nav-model';

const item = (id: string, href: ShellNavItem['href']): ShellNavItem => ({
  id, label: id, icon: 'users', accent: 'blue', href, header: { title: id, subtitle: '' }, subTabs: [],
});

const EVENTS = item('events', { kind: 'static', path: '/events' });
const GUESTS = item('guests', { kind: 'event', segment: 'guests' });
const HALLS = item('admin-halls', { kind: 'static', path: '/admin/halls' });
const USERS = item('users', { kind: 'static', path: '/admin/users' });
const PROFILE = item('profile', { kind: 'static', path: '/profile' });
const MODEL = { main: [EVENTS, GUESTS], admin: [USERS, HALLS, PROFILE] };

describe('platform apps', () => {
  it('lists every nav entry the manifests declare in exactly one live app, or as an account entry', () => {
    const claimed = PLATFORM_APPS.flatMap((a) => [...a.groups, ...(a.eventGroups ?? [])].flatMap((g) => g.navIds));
    expect(new Set(claimed).size).toBe(claimed.length);
    const declared = [...registry.navFor('main'), ...registry.navFor('admin')].map((n) => n.id);
    const missing = declared.filter((id) => !claimed.includes(id) && !ACCOUNT_NAV_IDS.includes(id));
    expect(missing).toEqual([]);
  });

  it('groups the entries the actor may open per app and drops apps with none', () => {
    const apps = resolveApps({ main: [EVENTS], admin: [PROFILE] });
    expect(apps.map((a) => a.app.id)).toEqual(['events']);
    expect(apps[0]!.groups).toEqual([{ title: 'Nghiệp vụ', items: [EVENTS] }]);
  });

  it('keeps the entries of one event out of the list sidebar and the other way round', () => {
    const [events] = resolveApps(MODEL);
    expect(events!.items.map((n) => n.id)).toEqual(['events', 'admin-halls']);
    expect(events!.eventItems).toEqual([GUESTS]);
    expect(events!.eventGroups).toEqual([{ title: 'Trước sự kiện', items: [GUESTS] }]);
    for (const a of PLATFORM_APPS) {
      const outside = new Set(a.groups.flatMap((g) => g.navIds));
      const inside = (a.eventGroups ?? []).flatMap((g) => g.navIds);
      expect(inside.filter((id) => outside.has(id))).toEqual([]);
    }
    const declared = new Map([...registry.navFor('main'), ...registry.navFor('admin')].map((n) => [n.id, n]));
    for (const a of PLATFORM_APPS) {
      expect(a.groups.flatMap((g) => g.navIds).filter((id) => declared.get(id)?.href.kind === 'event')).toEqual([]);
      expect((a.eventGroups ?? []).flatMap((g) => g.navIds).filter((id) => declared.get(id)?.href.kind !== 'event')).toEqual([]);
    }
  });

  it('has three live apps (bidding, events, system administration) and none planned', () => {
    expect(PLATFORM_APPS.filter((a) => !a.planned).map((a) => a.id)).toEqual(['bidding', 'events', 'system']);
    expect(plannedApps()).toEqual([]);
    const planned: PlatformApp = { id: 'x', name: 'X', shortName: 'X', tone: 'blue', description: '', icon: 'users', planned: true, groups: [] };
    expect(plannedApps([...PLATFORM_APPS, planned]).map((a) => a.id)).toEqual(['x']);
    expect(resolveApps(MODEL, [...PLATFORM_APPS, planned]).map((a) => a.app.id)).toEqual(['events', 'system']);
    expect(resolveApps(MODEL).map((a) => a.app.id)).toEqual(['events', 'system']);
  });

  it('puts an entry no app lists into the app claiming its section', () => {
    const stray = item('new-report', { kind: 'static', path: '/reports-x' });
    const apps: PlatformApp[] = [
      { id: 'a', name: 'A', shortName: 'A', tone: 'blue', description: '', icon: 'users', claimsUnlisted: 'main', groups: [{ title: 'G', navIds: ['events'] }] },
    ];
    expect(resolveApps({ main: [EVENTS, stray], admin: [] }, apps)[0]!.items).toEqual([EVENTS, stray]);
  });

  it('finds the app of a page, of /go/<nav>, and none on home or account pages', () => {
    const apps = resolveApps(MODEL);
    expect(currentApp(apps, '/events/e1/guests')?.app.id).toBe('events');
    expect(currentApp(apps, '/admin/halls')?.app.id).toBe('events');
    expect(currentApp(apps, '/admin/users/u1')?.app.id).toBe('system');
    expect(currentApp(apps, '/go/guests')?.app.id).toBe('events');
    expect(currentApp(apps, '/')).toBeNull();
    expect(currentApp(apps, '/profile')).toBeNull();
  });

  it('opens an app on its first entry the actor may use', () => {
    const [events, system] = resolveApps(MODEL);
    expect(appHomeHref(events!)).toBe('/events');
    expect(appHomeHref(system!)).toBe('/admin/users');
  });

  it('places all admin management items into dedicated bottom Admin groups for bidding and events', () => {
    const fullModel = {
      main: [
        ...registry.navFor('main').map((n) => ({ id: n.id, label: n.label, icon: n.icon, accent: n.accent, href: n.href, header: n.header, subTabs: [] })),
      ],
      admin: [
        ...registry.navFor('admin').map((n) => ({ id: n.id, label: n.label, icon: n.icon, accent: n.accent, href: n.href, header: n.header, subTabs: [] })),
      ],
    };
    const apps = resolveApps(fullModel);
    const bidding = apps.find((a) => a.app.id === 'bidding')!;
    const events = apps.find((a) => a.app.id === 'events')!;
    const system = apps.find((a) => a.app.id === 'system')!;

    expect(bidding.groups.map((g) => ({ title: g.title, admin: Boolean(g.admin), ids: g.items.map((i) => i.id) }))).toEqual([
      { title: 'Đấu thầu', admin: false, ids: ['bid-board', 'bid-legal'] },
      { title: 'Quản trị đấu thầu', admin: true, ids: ['bid-processes', 'bid-admin-legal'] },
    ]);
    expect(events.groups.map((g) => ({ title: g.title, admin: Boolean(g.admin), ids: g.items.map((i) => i.id) }))).toEqual([
      { title: 'Nghiệp vụ', admin: false, ids: ['events', 'templates', 'directory'] },
      { title: 'Quản trị sự kiện', admin: true, ids: ['admin-halls', 'admin-templates', 'admin-guests', 'admin-quotas', 'admin-integrations'] },
    ]);
    expect(system.groups.map((g) => ({ title: g.title, ids: g.items.map((i) => i.id) }))).toEqual([
      { title: 'Quản trị', ids: ['users'] },
      { title: 'Cấu hình chung', ids: ['admin', 'admin-holidays'] },
      { title: 'Dữ liệu', ids: ['admin-backups', 'admin-audit'] },
    ]);

    expect(currentApp(apps, '/admin/settings/integrations')?.app.id).toBe('events');
    expect(currentApp(apps, '/admin/settings/quotas')?.app.id).toBe('events');
    expect(currentApp(apps, '/bidding/admin/legal')?.app.id).toBe('bidding');
    expect(currentApp(apps, '/directory')?.app.id).toBe('events');

    const staffOnlyApps = resolveApps({ main: fullModel.main, admin: [] });
    expect(staffOnlyApps.find((a) => a.app.id === 'bidding')?.groups.map((g) => g.title)).toEqual(['Đấu thầu']);
    expect(staffOnlyApps.find((a) => a.app.id === 'events')?.groups.map((g) => g.title)).toEqual(['Nghiệp vụ']);
    expect(staffOnlyApps.find((a) => a.app.id === 'system')).toBeUndefined();
  });
});
