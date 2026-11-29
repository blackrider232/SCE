'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import { AppIcon } from './app-icon';
import { appHomeHref, type ResolvedApp } from './apps';
import { activeNav, eventIdFromPath, resolveHref, type ShellNavItem } from './nav-model';

const RAIL_BUTTON =
  'flex min-h-touch shrink-0 items-center gap-2.5 rounded-control px-2.5 text-sm text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink';

function NavGroup({
  title, items, current, eventId, collapsed, badges, admin, onNavigate,
}: {
  title: string;
  items: ReadonlyArray<ShellNavItem>;
  current: ShellNavItem | null;
  eventId: string | null;
  collapsed: boolean;
  badges: Readonly<Record<string, ReactNode>>;
  admin?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <section aria-label={title} className={cn(admin && 'mt-3 border-t border-line pt-2')}>
      <h2 className={cn('px-2.5 pb-1 pt-3 text-xs font-medium text-ink-muted', admin && !collapsed && 'flex items-center gap-1.5', collapsed && 'sr-only')}>
        {admin && !collapsed && <Icon name="shield" size={12} className="shrink-0 text-ink-muted" />}
        <span>{title}</span>
      </h2>
      <ul className="space-y-px">
        {items.map((item) => {
          const active = current?.id === item.id;
          const badge = badges[item.id];
          return (
            <li key={item.id}>
              <Link
                href={resolveHref(item.href, item.id, eventId)}
                aria-current={active ? 'page' : undefined}
                aria-label={collapsed ? item.label : undefined}
                title={item.tooltip ?? item.label}
                onClick={onNavigate}
                className={cn(
                  'relative flex min-h-touch items-center gap-2.5 rounded-control px-2.5 text-sm transition-colors',
                  collapsed && 'justify-center px-0',
                  active ? 'bg-selected font-semibold text-ink' : 'text-ink-2 hover:bg-surface-3 hover:text-ink',
                )}
              >
                {active && <span aria-hidden="true" className="absolute inset-y-1.5 -left-2 w-0.75 rounded-r-full bg-link" />}
                <Icon name={item.icon} size={16} className={cn('shrink-0', active ? 'text-link' : 'text-ink-muted')} />
                {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                {!collapsed && badge}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The open app's name above its navigation, in the app's colour. */
function AppTitle({ app, collapsed, onNavigate }: { app: ResolvedApp; collapsed: boolean; onNavigate?: () => void }) {
  return (
    <Link
      href={appHomeHref(app)}
      onClick={onNavigate}
      title={app.app.name}
      aria-label={collapsed ? app.app.name : undefined}
      className={cn('flex min-w-0 items-center gap-2.5 rounded-control px-2 py-2 hover:bg-surface-3', collapsed && 'justify-center px-0')}
    >
      <AppIcon app={app.app} size="md" />
      {!collapsed && <span className="min-w-0 truncate text-sm font-semibold text-ink">{app.app.name}</span>}
    </Link>
  );
}

/** Inside an event: the way back to the list and the search that switches to another event. */
function EventRailTop({ collapsed, onOpenPicker, onNavigate }: { collapsed: boolean; onOpenPicker?: () => void; onNavigate?: () => void }) {
  return (
    <div className="space-y-1.5 pb-1 pt-2">
      <Link href="/events" onClick={onNavigate} title="Tất cả sự kiện" aria-label={collapsed ? 'Tất cả sự kiện' : undefined} className={cn(RAIL_BUTTON, 'w-full', collapsed && 'justify-center px-0')}>
        <Icon name="arrow-left" size={16} />
        {!collapsed && 'Tất cả sự kiện'}
      </Link>
      <button
        type="button"
        onClick={onOpenPicker}
        aria-haspopup="dialog"
        aria-label="Chuyển sự kiện"
        title="Chuyển sự kiện (Ctrl K)"
        className={cn('flex min-h-touch w-full items-center gap-2.5 rounded-control border border-control-border bg-surface px-2.5 text-sm text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink', collapsed && 'justify-center px-0')}
      >
        <Icon name="arrow-left-right" size={16} className="shrink-0 text-ink-muted" />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate text-left">Chuyển sự kiện</span>
            <kbd aria-hidden="true" className="rounded-badge border border-line-strong bg-surface px-1.5 text-2xs font-semibold text-ink-2">Ctrl K</kbd>
          </>
        )}
      </button>
    </div>
  );
}

/**
 * One app's grouped entries. Shared by the desktop rail and the menu drawer. Inside an event (/events/<id>/...) the
 * rail shows only that event's entries, so the event is chosen once and every part works in it.
 */
export function AppNavGroups({
  app, pathname, collapsed = false, badges, onNavigate, onOpenPicker,
}: {
  app: ResolvedApp;
  pathname: string;
  collapsed?: boolean;
  badges: Readonly<Record<string, ReactNode>>;
  onNavigate?: () => void;
  onOpenPicker?: () => void;
}) {
  const eventId = eventIdFromPath(pathname);
  if (eventId && app.eventItems.length > 0) {
    const current = activeNav(app.eventItems, pathname);
    return (
      <>
        <EventRailTop collapsed={collapsed} onOpenPicker={onOpenPicker} onNavigate={onNavigate} />
        {app.eventGroups.map((g) => (
          <NavGroup key={g.title} title={g.title} items={g.items} current={current} eventId={eventId} collapsed={collapsed} badges={badges} admin={g.admin} onNavigate={onNavigate} />
        ))}
      </>
    );
  }
  const current = activeNav(app.items, pathname);
  return (
    <>
      {app.groups.map((g) => (
        <NavGroup key={g.title} title={g.title} items={g.items} current={current} eventId={null} collapsed={collapsed} badges={badges} admin={g.admin} onNavigate={onNavigate} />
      ))}
    </>
  );
}

/** The desktop rail: the app's name, its grouped entries, and the way back to the home screen and the collapse control. */
export function SidebarContent({
  app, pathname, collapsed = false, badges, onNavigate, onToggleCollapse, onOpenPicker,
}: {
  app: ResolvedApp;
  pathname: string;
  collapsed?: boolean;
  badges: Readonly<Record<string, ReactNode>>;
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
  onOpenPicker?: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn('shrink-0 border-b border-line p-2', collapsed && 'flex justify-center')}>
        <AppTitle app={app} collapsed={collapsed} onNavigate={onNavigate} />
      </div>
      <nav aria-label={`Chức năng ${app.app.name}`} className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-1">
        <AppNavGroups app={app} pathname={pathname} collapsed={collapsed} badges={badges} onNavigate={onNavigate} onOpenPicker={onOpenPicker} />
      </nav>
      <div className={cn('shrink-0 space-y-px border-t border-line p-2', collapsed && 'flex flex-col items-center')}>
        <Link href="/" onClick={onNavigate} title="Về trang chủ" aria-label={collapsed ? 'Về trang chủ' : undefined} className={cn(RAIL_BUTTON, collapsed && 'w-touch justify-center px-0')}>
          <Icon name="house" size={16} />
          {!collapsed && 'Về trang chủ'}
        </Link>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
            className={cn(RAIL_BUTTON, 'w-full', collapsed && 'w-touch justify-center px-0')}
          >
            <Icon name={collapsed ? 'panel-left-open' : 'panel-left-close'} size={16} />
            {!collapsed && <span aria-hidden="true">Thu gọn</span>}
          </button>
        )}
      </div>
    </div>
  );
}
