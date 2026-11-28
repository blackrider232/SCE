'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import { AppIcon } from './app-icon';
import { appHomeHref, type ResolvedApp } from './apps';
import { AppNavGroups } from './sidebar';

const ROW = 'flex min-h-touch items-center gap-2.5 rounded-control px-2.5 text-sm transition-colors';

/** The menu drawer below lg: the apps (the top bar's tabs) and the open app's functions. */
export function DrawerNav({
  brand, apps, current, pathname, badges, onClose, onOpenPicker,
}: {
  brand: string;
  apps: ReadonlyArray<ResolvedApp>;
  current: ResolvedApp | null;
  pathname: string;
  badges: Readonly<Record<string, ReactNode>>;
  onClose: () => void;
  onOpenPicker?: () => void;
}) {
  const home = pathname === '/';
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-line pl-3 pr-1.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed small PNG from /public, no optimizer needed */}
        <img src="/icons/app-icon-192.png" alt="" width={32} height={32} className="size-8 rounded-control border border-line bg-paper p-0.5" />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{brand}</span>
        <button type="button" onClick={onClose} aria-label="Đóng menu" title="Đóng menu" className="flex size-touch items-center justify-center rounded-control text-ink-muted hover:bg-surface-3 hover:text-ink">
          <Icon name="x" size={18} />
        </button>
      </div>
      <nav aria-label="Menu" className="min-h-0 flex-1 overflow-y-auto p-2">
        <section aria-label="Ứng dụng">
          <h2 className="px-2.5 pb-1 pt-2 text-xs font-medium text-ink-muted">Ứng dụng</h2>
          <ul className="space-y-px">
            <li>
              <Link href="/" onClick={onClose} aria-current={home ? 'page' : undefined} className={cn(ROW, home ? 'bg-selected font-semibold text-ink' : 'text-ink-2 hover:bg-surface-3')}>
                <Icon name="house" size={16} className={home ? 'text-link' : 'text-ink-muted'} />
                Trang chủ
              </Link>
            </li>
            {apps.map((a) => {
              const active = current?.app.id === a.app.id;
              return (
                <li key={a.app.id}>
                  <Link href={appHomeHref(a)} onClick={onClose} aria-current={active ? 'true' : undefined} className={cn(ROW, active ? 'font-semibold text-ink' : 'text-ink-2 hover:bg-surface-3')}>
                    <AppIcon app={a.app} size="sm" />
                    {a.app.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
        {current && (
          <div className="mt-2 border-t border-line pt-1">
            <AppNavGroups app={current} pathname={pathname} badges={badges} onNavigate={onClose} onOpenPicker={onOpenPicker} />
          </div>
        )}
      </nav>
    </div>
  );
}
