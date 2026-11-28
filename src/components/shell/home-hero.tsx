'use client';

import Link from 'next/link';
import type { IconName } from '@/components/ui/kit.types';
import type { Tone } from '@/core/vocab';
import { useToast } from '@/components/ui/toast';
import { appHomeHref, plannedApps, type ResolvedApp } from './apps';
import type { ShellModel } from './nav-model';
import { AppIcon } from './app-icon';
import { HomeSkyline } from './home-backdrop';
import { QuickFind } from './quick-find';

interface Tile { id: string; label: string; href: string | null; icon: IconName; tone: Tone }

/**
 * Hero tiles: one per app the actor can open, then the planned apps (href null, shown as "Sắp có").
 * The functions inside an app are in its sidebar and in the search, never tiles here.
 */
export function heroTiles(apps: ReadonlyArray<ResolvedApp>): Tile[] {
  return [
    ...apps.map((a) => ({ id: a.app.id, label: a.app.name, href: appHomeHref(a), icon: a.app.icon, tone: a.app.tone })),
    ...plannedApps().map((a) => ({ id: a.id, label: a.name, href: null, icon: a.icon, tone: a.tone })),
  ];
}

const TILE_FRAME = 'flex size-20 items-center justify-center rounded-[1.375rem] bg-paper shadow-tile transition-transform group-hover:-translate-y-0.5';
const TILE_LINK = 'group flex w-full flex-col items-center gap-2.5 rounded-card text-center focus-visible:outline-on-hero';

export { HomeBackdrop } from './home-backdrop';

/**
 * The home screen's banner: the greeting (the page's h1), a large function search and the apps as white icon tiles,
 * on HomeBackdrop, with Hà Nội's skyline standing where the page content overlaps its lower edge.
 */
export function HomeHero({ model, apps, pathname }: { model: ShellModel; apps: ReadonlyArray<ResolvedApp>; pathname: string }) {
  const tiles = heroTiles(apps);
  const toast = useToast();
  return (
    <section data-shell aria-labelledby="home-title" className="relative px-4 pb-48 pt-10 text-on-hero sm:pt-14">
      <HomeSkyline className="pointer-events-none absolute inset-x-0 bottom-40 h-[clamp(5.5rem,8vw,9rem)]" />
      <div className="relative mx-auto max-w-5xl text-center">
        <h1 id="home-title" className="text-2xl font-bold tracking-tight sm:text-3xl">Chào mừng bạn đến với {model.brand.title}</h1>
        <p className="mt-2 text-sm text-on-hero-muted sm:text-base">Xin chào {model.user.name}. Không gian làm việc số dùng chung của cán bộ Trung tâm.</p>
        <div className="mx-auto mt-6 max-w-3xl">
          <QuickFind apps={apps} eventId={null} pathname={pathname} variant="hero" />
        </div>
        <ul className="mt-9 flex flex-wrap justify-center gap-x-3 gap-y-6 sm:gap-x-8">
          {tiles.map((t) => (
            <li key={t.id} className="w-26 sm:w-36">
              {t.href ? (
                <Link href={t.href} className={TILE_LINK}>
                  <span className={TILE_FRAME}><AppIcon app={t} size="xl" /></span>
                  <span className="text-sm leading-5 text-on-hero">{t.label}</span>
                </Link>
              ) : (
                <button type="button" onClick={() => toast.info(`${t.label} đang được xây dựng và sẽ sớm đưa vào sử dụng.`)} className={TILE_LINK}>
                  <span className={`relative ${TILE_FRAME}`}>
                    <AppIcon app={t} size="xl" />
                    <span data-tone="amber" aria-hidden="true" className="absolute -right-2 -top-2 rounded-full border-2 border-paper bg-(--tone-solid) px-1.5 py-px text-2xs font-semibold text-(--tone-on-solid)">Sắp có</span>
                  </span>
                  <span className="text-sm leading-5 text-on-hero">{t.label}<span className="sr-only">, sắp có</span></span>
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
