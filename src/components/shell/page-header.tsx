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
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2 pb-4 pt-4">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-xl font-bold leading-8 tracking-tight text-ink sm:truncate sm:text-2xl">{title}</h1>
          {subtitle && <p className="mt-0.5 line-clamp-2 max-w-3xl text-sm text-ink-muted">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {badge}
          {undo && <UndoControls />}
          {headerActions.length > 0 && <div className="ml-1 flex flex-wrap items-center gap-2">{headerActions}</div>}
        </div>
      </div>
      {subTabs && <div className="mb-4">{subTabs}</div>}
    </div>
  );
}
