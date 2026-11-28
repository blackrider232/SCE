import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { HOME_PANEL, Widget } from './home';

/** One placeholder shape: a soft shimmer sweeping across the surface tone (static under reduced motion). */
export function Bone({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('block animate-shimmer rounded-full bg-linear-to-r from-line via-surface-3 to-line bg-[length:200%_100%]', className)} />;
}

function Busy({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">Đang tải…</span>
      {children}
    </div>
  );
}

/**
 * The home screen while its data is read: the same white panel and the same two widgets (real titles, so nothing
 * moves when the data arrives), with placeholder rows shaped like an agenda entry and a task.
 */
export function HomeSkeleton() {
  return (
    <Busy className={HOME_PANEL}>
      <div className="grid gap-5 lg:grid-cols-2">
        <Widget id="home-agenda-loading" icon="calendar" title="Sự kiện sắp tới">
          <ul className="divide-y divide-line px-5">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-start gap-4 py-3.5">
                <span className="w-16 shrink-0 overflow-hidden rounded-control border border-line">
                  <span className="block bg-surface-3 py-1"><Bone className="mx-auto h-2.5 w-9" /></span>
                  <span className="block py-2"><Bone className="mx-auto h-3.5 w-10" /></span>
                </span>
                <span className="min-w-0 flex-1 space-y-2 border-l-2 border-line pl-3 pt-0.5">
                  <Bone className="h-2.5 w-24" />
                  <Bone className={cn('h-4', i === 1 ? 'w-3/5' : 'w-4/5')} />
                  <Bone className="h-2.5 w-2/3" />
                </span>
              </li>
            ))}
          </ul>
        </Widget>
        <Widget id="home-tasks-loading" icon="list-check" title="Việc cần xử lý">
          <ul className="divide-y divide-line px-5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <li key={i} className="flex items-center gap-3 py-3">
                <span aria-hidden="true" className="size-4.5 shrink-0 rounded-full border-2 border-line" />
                <span className="min-w-0 flex-1 space-y-2">
                  <Bone className={cn('h-3.5', ['w-4/5', 'w-3/5', 'w-2/3'][i % 3])} />
                  <Bone className="h-2.5 w-1/2" />
                </span>
                <Bone className="h-3 w-20 shrink-0" />
                <Bone className="h-3.5 w-10 shrink-0" />
              </li>
            ))}
          </ul>
        </Widget>
      </div>
    </Busy>
  );
}

/** Any other page while its data is read: a figures band and a table, so a click answers at once and the chrome stays put. */
export function PageSkeleton() {
  return (
    <Busy className="space-y-4">
      <div className="grid grid-cols-2 overflow-hidden rounded-card border border-line bg-surface shadow-card lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2.5 px-4 py-3.5 shadow-[1px_0_0_0_var(--line),0_1px_0_0_var(--line)]">
            <Bone className="h-2.5 w-20" />
            <Bone className="h-5 w-12" />
            <Bone className="h-2.5 w-28" />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Bone className="h-touch min-w-56 flex-1 rounded-control" />
        <Bone className="h-touch w-40 rounded-control" />
        <Bone className="h-touch w-32 rounded-control" />
      </div>
      <div className="overflow-hidden rounded-card border border-line bg-surface">
        <div className="flex gap-6 border-b border-line-strong bg-surface-2 px-4 py-3">
          {['w-28', 'w-36', 'w-20', 'w-24'].map((w) => <Bone key={w} className={cn('h-2.5', w)} />)}
        </div>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-6 border-b border-line px-4 py-3.5 last:border-b-0">
            <Bone className={cn('h-3.5', i % 2 ? 'w-40' : 'w-52')} />
            <Bone className="h-3 w-44 max-md:hidden" />
            <Bone className="h-5 w-20 rounded-badge max-md:hidden" />
            <Bone className="ml-auto h-3 w-16" />
          </div>
        ))}
      </div>
    </Busy>
  );
}
