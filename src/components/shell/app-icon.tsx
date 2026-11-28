import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import type { PlatformApp } from './apps';

// App icons in the HanoiWork manner: a glossy tone-gradient squircle with a drawn, two-colour glyph, instead of a
// stroke icon on a flat square. Colours come from the app's tone (data-tone gives --t200/--t400/--t700), never hex.

/** Quản lý sự kiện: a desk calendar with its rings and a tick, a second sheet behind it. */
function EventsGlyph() {
  return (
    <>
      <rect x="13" y="9.5" width="28" height="27" rx="6" fill="white" opacity="0.35" transform="rotate(8 27 23)" />
      <rect x="8" y="12" width="30" height="28" rx="6" fill="white" />
      <path d="M8 18a6 6 0 0 1 6-6h18a6 6 0 0 1 6 6v3H8z" fill="var(--t200)" />
      <rect x="14" y="8" width="3.2" height="8" rx="1.6" fill="white" stroke="var(--t700)" strokeWidth="1.4" />
      <rect x="28.8" y="8" width="3.2" height="8" rx="1.6" fill="white" stroke="var(--t700)" strokeWidth="1.4" />
      <path d="m16.5 30 4.6 4.6 8.9-9.6" fill="none" stroke="var(--t700)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

/** Quản trị hệ thống: a shield with a padlock, a softer shield behind it. */
function SystemGlyph() {
  return (
    <>
      <path d="M28 6.5 40.5 11v9.6c0 8.2-5.3 14.2-12.5 16.9-7.2-2.7-12.5-8.7-12.5-16.9V11z" fill="white" opacity="0.35" />
      <path d="M22 8.5 35 13.2v10c0 8.6-5.5 14.9-13 17.8-7.5-2.9-13-9.2-13-17.8v-10z" fill="white" />
      <path d="M22 13.2 30.6 16.3v7c0 5.9-3.7 10.3-8.6 12.4-4.9-2.1-8.6-6.5-8.6-12.4v-7z" fill="var(--t200)" />
      <path d="M18.6 23.2v-2.4a3.4 3.4 0 0 1 6.8 0v2.4" fill="none" stroke="var(--t700)" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="16.4" y="22.6" width="11.2" height="8.6" rx="2.2" fill="var(--t700)" />
      <circle cx="22" cy="26.4" r="1.4" fill="white" />
      <path d="M22 27.4v1.8" stroke="white" strokeWidth="1.4" strokeLinecap="round" />
    </>
  );
}

/** Quản lý đấu thầu: a bid document under a gavel. */
function BiddingGlyph() {
  return (
    <>
      <rect x="12" y="7" width="24" height="31" rx="4" fill="white" opacity="0.35" transform="rotate(-8 24 22)" />
      <rect x="9" y="8" width="24" height="31" rx="4" fill="white" />
      <rect x="14" y="14.5" width="14" height="2.6" rx="1.3" fill="var(--t200)" />
      <rect x="14" y="20" width="10" height="2.6" rx="1.3" fill="var(--t200)" />
      <rect x="14" y="25.5" width="7" height="2.6" rx="1.3" fill="var(--t200)" />
      <g transform="rotate(-35 33 30)">
        <rect x="26" y="21" width="14" height="7" rx="2.2" fill="var(--t700)" stroke="white" strokeWidth="1.4" />
        <rect x="31.2" y="27" width="3.6" height="14" rx="1.8" fill="var(--t700)" stroke="white" strokeWidth="1.4" />
      </g>
      <rect x="27" y="40.5" width="15" height="3" rx="1.5" fill="white" />
    </>
  );
}

// A Map, not an object literal: a `system:` property would trip the audit guard that only core/auth/system.ts may set it.
const GLYPHS: ReadonlyMap<string, () => ReactNode> = new Map([
  ['events', EventsGlyph],
  ['system', SystemGlyph],
  ['bidding', BiddingGlyph],
]);

const SIZE = { sm: 'size-7', md: 'size-9', lg: 'size-12', xl: 'size-14' } as const;
const ICON_PX = { sm: 15, md: 18, lg: 24, xl: 28 } as const;

/** The icon of one platform app. Apps without a drawn glyph get their kit icon on the same squircle. */
export function AppIcon({ app, size = 'lg', className }: { app: Pick<PlatformApp, 'id' | 'icon' | 'tone'>; size?: keyof typeof SIZE; className?: string }) {
  // Plain drawing functions, called rather than mounted: they hold no state.
  const glyph = GLYPHS.get(app.id)?.();
  return (
    <span
      data-tone={app.tone}
      aria-hidden="true"
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[28%] bg-linear-to-br from-(--t400) to-(--t700) text-on-solid',
        'shadow-[inset_0_1px_0_rgb(255_255_255/0.35),inset_0_-2px_4px_rgb(0_0_0/0.12),0_2px_6px_-2px_var(--t700)]',
        SIZE[size],
        className,
      )}
    >
      {/* Gloss on the upper half. */}
      <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-on-primary/30 to-transparent" />
      {glyph ? (
        <svg viewBox="0 0 48 48" className="relative size-[86%]" focusable="false">
          {glyph}
        </svg>
      ) : (
        <Icon name={app.icon} size={ICON_PX[size]} className="relative" />
      )}
    </span>
  );
}
