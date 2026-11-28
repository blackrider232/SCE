'use client';

import type { ReactNode } from 'react';
import { UndoControls } from './undo-controls';

/**
 * The page's own header under the masthead: the one h1, a short description, the page tools
 * (feature badge, undo and redo, header actions) and, outside events, the sub-tab bar flush with its bottom edge.
 */
export function PageHeader({
  title, subtitle, badge, headerActions, subTabs, undo = true,
}: {
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  headerActions: ReadonlyArray<ReactNode>;
  subTabs?: ReactNode;
  /** Undo and redo; off on the home screen, where nothing is edited. */
  undo?: boolean;
}) {
  return (
    <div data-shell className="px-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pb-2 pt-2.5">
        <div className="flex min-w-0 flex-1 basis-72 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h1 className="text-lg font-bold leading-7 tracking-tight text-ink sm:truncate sm:text-xl">{title}</h1>
          {subtitle && <p className="hidden truncate text-xs text-ink-muted 2xl:inline">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {badge}
          {undo && <UndoControls />}
          {headerActions.length > 0 && <div className="ml-1 flex flex-wrap items-center gap-2">{headerActions}</div>}
        </div>
      </div>
      {subTabs && <div className="mb-2.5">{subTabs}</div>}
    </div>
  );
}
