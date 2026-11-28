'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { KpiCardProps } from './kit.types';
import { cn } from './cn';
import { Icon } from './icons';
import { Badge } from './badge';
import { ProgressBar } from './progress-bar';

/** A clickable card is a real button or link; a plain one is a div. */
export function KpiCard({ label, value, icon, accent, ofTotal, caption, progress, badge, highlight, onClick, href }: KpiCardProps) {
  const interactive = Boolean(onClick || href);
  // flex-col + justify-start: a <button> card would otherwise centre its content when the grid stretches it.
  // highlight is a solid accent rule on the left edge, not a tinted card: the number stays on a neutral surface.
  const className = cn(
    'flex h-full w-full flex-col justify-start rounded-card border border-line bg-surface px-4 py-3.5 text-left shadow-card',
    highlight && 'border-l-3 border-l-(--tone-solid) pl-3.5',
    interactive && 'transition-colors hover:border-line-strong hover:bg-surface-2',
  );

  const body: ReactNode = (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <Icon name={icon} size={14} className="shrink-0" />
            {label}
          </p>
          <p className="mt-1.5 flex items-baseline gap-1.5 text-2xl font-semibold tracking-tight tabular-nums text-ink">
            {value}
            {ofTotal !== undefined && <span className="text-sm font-normal text-ink-muted">/ {ofTotal}</span>}
          </p>
        </div>
        {interactive && <Icon name="chevron-right" size={14} className="mt-0.5 shrink-0 text-ink-muted opacity-70" />}
      </div>
      {(caption || badge) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {badge && <Badge tone={badge.tone} pulse={badge.pulse}>{badge.text}</Badge>}
          {caption && <p className="text-xs text-ink-muted">{caption}</p>}
        </div>
      )}
      {progress && (
        <div className="mt-3">
          <ProgressBar value={progress.value} max={progress.max} label={label} compact />
        </div>
      )}
    </>
  );

  if (href) {
    return <Link href={href} data-tone={accent} className={className}>{body}</Link>;
  }
  if (onClick) {
    return <button type="button" onClick={onClick} data-tone={accent} className={className}>{body}</button>;
  }
  return <div data-tone={accent} className={className}>{body}</div>;
}
