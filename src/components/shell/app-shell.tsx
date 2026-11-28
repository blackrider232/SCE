'use client';

import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LinkTabs } from '@/components/ui/tabs';
import { cn } from '@/components/ui/cn';
import { SubTabCountContext } from '@/components/ui/sub-tab-counts';
import { useBoolPref } from '@/core/prefs';
import { SignOutForm } from './account-menu';
import { ACCOUNT_NAV_IDS, currentApp, resolveApps } from './apps';
import { Drawer } from './drawer';
import { DrawerNav } from './drawer-nav';
import { HomeBackdrop, HomeHero } from './home-hero';
import { IdleGuard } from './idle-guard';
import { Masthead } from './masthead';
import { activeNav, activeSubTab, eventIdFromPath, resolveHref, type ShellModel } from './nav-model';
import { PageHeader } from './page-header';
import { SidebarContent } from './sidebar';

/** Pre-rendered slot output from the features' slots.tsx, keyed by nav id where relevant. */
export interface ShellSlots {
  navBadges: Readonly<Record<string, ReactNode>>;
  topBarBadges: Readonly<Record<string, ReactNode>>;
  headerActions: ReadonlyArray<ReactNode>;
}

interface EventChrome {
  subTabs: ReactNode;
  setEventName: (name: string | null) => void;
  /** The "Chuyển sự kiện" dialog: opened from the event sidebar, rendered by the event layout. */
  picker: { open: boolean; setOpen: (open: boolean) => void };
}
const EventChromeContext = createContext<EventChrome | null>(null);

const CLOSED_PICKER = { open: false, setOpen: () => {} };

/** State of the event picker dialog, shared between the sidebar button and the dialog the event layout renders. */
export function useEventPicker(): EventChrome['picker'] {
  return useContext(EventChromeContext)?.picker ?? CLOSED_PICKER;
}

/**
 * Rendered by the event layout inside its header band. It puts the event name in the masthead, so a phone keeps
 * showing which event is open after the header scrolls away, and it places the active entry's sub-tabs here.
 */
export function EventSubTabs({ eventName }: { eventName: string }) {
  const chrome = useContext(EventChromeContext);
  const setEventName = chrome?.setEventName;
  useEffect(() => {
    setEventName?.(eventName);
    return () => setEventName?.(null);
  }, [setEventName, eventName]);
  return chrome?.subTabs ?? null;
}

/**
 * The platform frame: masthead (app launcher, account), the open app's collapsible sidebar (a drawer on phones),
 * the page header, the main region and the idle guard. Home and account pages have no app, so no sidebar.
 * It knows nothing about features; every label, route and badge arrives through `model` and `slots`.
 */
export function AppShell({ model, slots, children }: { model: ShellModel; slots: ShellSlots; children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useBoolPref('sce_sidebar_collapsed', false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const signOutForm = useRef<HTMLFormElement>(null);

  const apps = useMemo(() => resolveApps(model), [model]);
  const app = currentApp(apps, pathname);
  const all = [...model.main, ...model.admin];
  const current = activeNav(all, pathname);
  const sub = current && current.subTabs.length > 0 ? activeSubTab(current, pathname) : null;
  const eventId = eventIdFromPath(pathname);
  const profile = all.find((n) => ACCOUNT_NAV_IDS.includes(n.id));
  const profileHref = profile ? resolveHref(profile.href, profile.id, null) : null;
  const [eventName, setEventName] = useState<string | null>(null);
  const [counts, setCounts] = useState<Readonly<Record<string, number | string>>>({});
  const setSubTabCount = useCallback((id: string, count: number | string | null) => {
    setCounts((prev) => {
      if (count === null) {
        if (!(id in prev)) return prev;
        return Object.fromEntries(Object.entries(prev).filter(([key]) => key !== id));
      }
      return prev[id] === count ? prev : { ...prev, [id]: count };
    });
  }, []);

  const subTabs = current && current.subTabs.length > 0 && (
    <LinkTabs
      variant="segmented"
      label={`Phân mục ${current.label}`}
      activeId={sub?.id ?? ''}
      items={current.subTabs.map((t) => ({ id: t.id, label: t.label, href: resolveHref(t.href, current.id, eventId), count: counts[t.id] }))}
    />
  );

  const picker = useMemo(() => ({ open: pickerOpen, setOpen: setPickerOpen }), [pickerOpen]);
  const home = pathname === '/';
  // /go/<nav> asks which event to open an area in; it is not the area's own page.
  const choosingEvent = pathname.startsWith('/go/');
  const title = choosingEvent ? 'Chọn sự kiện' : (current?.header.title ?? model.brand.title);
  const subtitle = eventId || choosingEvent ? undefined : current?.header.subtitle;

  return (
    <div className="flex min-h-dvh flex-col">
      <Masthead
        model={model}
        apps={apps}
        current={app}
        context={eventId ? eventName : null}
        profileHref={profileHref}
        pathname={pathname}
        eventId={eventId}
        onOpenMenu={() => setDrawerOpen(true)}
      />

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} label="Menu điều hướng">
        <DrawerNav
          brand={model.brand.title}
          apps={apps}
          current={app}
          pathname={pathname}
          badges={slots.navBadges}
          onClose={() => setDrawerOpen(false)}
          onOpenPicker={() => { setDrawerOpen(false); setPickerOpen(true); }}
        />
      </Drawer>

      {home ? (
        <div className="relative flex flex-1 flex-col">
          <HomeBackdrop />
          <HomeHero model={model} apps={apps} pathname={pathname} />
          <main id="main-content" tabIndex={-1} className="relative min-w-0 flex-1 px-3 pb-10 outline-none sm:px-6">
            <SubTabCountContext.Provider value={setSubTabCount}>
              <EventChromeContext.Provider value={{ subTabs: null, setEventName, picker }}>{children}</EventChromeContext.Provider>
            </SubTabCountContext.Provider>
          </main>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          {app && (
            <aside
              data-shell
              aria-label="Thanh bên"
              className={cn(
                'sticky top-16 hidden h-[calc(100dvh-4rem)] shrink-0 border-r border-line bg-surface transition-[width] duration-200 md:block',
                collapsed ? 'w-16' : 'w-64',
              )}
            >
              <SidebarContent
                app={app}
                pathname={pathname}
                collapsed={collapsed}
                badges={slots.navBadges}
                onToggleCollapse={() => setCollapsed(!collapsed)}
                onOpenPicker={() => setPickerOpen(true)}
              />
            </aside>
          )}

          <div className="flex min-w-0 flex-1 flex-col">
            <PageHeader
              title={title}
              subtitle={subtitle}
              badge={current ? slots.topBarBadges[current.id] : undefined}
              headerActions={slots.headerActions}
              subTabs={eventId ? undefined : subTabs || undefined}
            />
            <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 pb-8 pt-1 outline-none sm:px-6">
              <SubTabCountContext.Provider value={setSubTabCount}>
                <EventChromeContext.Provider value={{ subTabs: eventId ? subTabs : null, setEventName, picker }}>{children}</EventChromeContext.Provider>
              </SubTabCountContext.Provider>
            </main>
          </div>
        </div>
      )}

      <SignOutForm formRef={signOutForm} />
      <IdleGuard onSignOut={() => signOutForm.current?.requestSubmit()} />
    </div>
  );
}
