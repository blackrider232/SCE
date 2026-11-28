'use client';

import Link from 'next/link';
import { Icon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import { AccountMenu } from './account-menu';
import { appHomeHref, type ResolvedApp } from './apps';
import { MASTHEAD_BUTTON } from './masthead-styles';
import type { ShellModel } from './nav-model';
import { OfflineIndicator } from './offline-indicator';
import { QuickFind } from './quick-find';

/** The function search in the bar, off the home screen. Hidden for now at the product owner's request; the home hero keeps its search. */
export const MASTHEAD_SEARCH = false;

const TAB = 'relative flex h-16 min-w-18 flex-col items-center justify-center gap-1 px-2 text-xs transition-colors';

/**
 * The platform bar on every signed-in page, in the HanoiWork style: emblem and platform name on the left,
 * the apps as icon tabs in the middle (Trang chủ, then each app), function search and the account on the right.
 * Below lg the tabs move into the menu drawer; on phones the bar also carries the page context (the open event).
 */
export function Masthead({
  model, apps, current, context, profileHref, pathname, eventId, onOpenMenu,
}: {
  model: ShellModel;
  apps: ReadonlyArray<ResolvedApp>;
  current: ResolvedApp | null;
  /** Short context for phones, e.g. the open event's name. */
  context: string | null;
  profileHref: string | null;
  pathname: string;
  eventId: string | null;
  onOpenMenu: () => void;
}) {
  const home = pathname === '/';
  return (
    <header data-shell className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-2 border-b border-masthead-line bg-masthead px-2 text-masthead-ink sm:px-4">
      <button type="button" onClick={onOpenMenu} aria-label="Mở menu" title="Mở menu" className={cn(MASTHEAD_BUTTON, 'lg:hidden')}>
        <Icon name="menu" size={20} />
      </button>
      <Link href="/" className="flex min-w-0 shrink-0 items-center gap-2.5 rounded-control py-1 pr-2" aria-label={`${model.brand.title}, trang chủ`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed small PNG from /public, no optimizer needed */}
        <img src="/icons/app-icon-192.png" alt="" width={40} height={40} className="size-10 shrink-0 rounded-control border border-line bg-paper p-0.5" />
        <span className="min-w-0 max-sm:hidden">
          <span className="block truncate text-base font-semibold leading-5 text-masthead-ink">{model.brand.title}</span>
          <span className="block truncate text-sm leading-5 text-masthead-muted">{model.user.roleLabel}</span>
        </span>
      </Link>
      <p className="min-w-0 flex-1 truncate px-1 text-sm font-medium sm:hidden">{context ?? current?.app.shortName ?? ''}</p>

      <nav aria-label="Ứng dụng" className="flex min-w-0 flex-1 justify-center max-lg:hidden">
        <ul className="flex items-stretch">
          <li>
            <Link href="/" aria-current={home ? 'page' : undefined} className={cn(TAB, home ? 'font-medium text-link' : 'text-masthead-muted hover:text-masthead-ink')}>
              <Icon name="house" size={22} />
              Trang chủ
              {home && <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5 rounded-t-full bg-link" />}
            </Link>
          </li>
          {apps.map((a) => {
            const active = current?.app.id === a.app.id;
            return (
              <li key={a.app.id}>
                <Link href={appHomeHref(a)} aria-current={active ? 'true' : undefined} title={a.app.name} className={cn(TAB, active ? 'font-medium text-link' : 'text-masthead-muted hover:text-masthead-ink')}>
                  <Icon name={a.app.icon} size={22} />
                  {a.app.shortName}
                  {active && <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5 rounded-t-full bg-link" />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="flex shrink-0 items-center gap-2 max-lg:ml-auto">
        {/* The home hero has the large search box; the bar keeps one elsewhere (hidden for now: MASTHEAD_SEARCH). */}
        {MASTHEAD_SEARCH && !home && <span className="max-md:hidden"><QuickFind apps={apps} eventId={eventId} pathname={pathname} /></span>}
        <OfflineIndicator />
        <AccountMenu user={model.user} profileHref={profileHref} pathname={pathname} />
      </div>
    </header>
  );
}
