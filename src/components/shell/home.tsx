import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import type { IconName } from '@/components/ui/kit.types';
import type { IsoDate } from '@/core/brand';
import { formatVNDate } from '@/core/dates';
import { resolveApps } from './apps';
import { HomeTaskCheck } from './home-task-check';
import type { ShellModel } from './nav-model';

/** Home widgets, as plain data the (app) root page reads from the features (the shell never imports a feature). */
export interface HomeWidgets {
  upcoming: ReadonlyArray<{ id: string; name: string; date: IsoDate; time: string; location: string; department: string; days: number }>;
  tasks: ReadonlyArray<{ eventId: string; eventName: string; stepId: string; title: string; deadline: IsoDate; days: number; assignee: string; canComplete: boolean }>;
  upcomingTotal: number;
  overdueTotal: number;
  dueSoonTotal: number;
}

export interface HomeBiddingDigest {
  totalPackages: number;
  activePackages: number;
  completedPackages: number;
  overduePackages: number;
  upcomingSteps: ReadonlyArray<{
    packageId: string;
    packageTitle: string;
    missionTitle: string;
    stepName: string;
    deadline: IsoDate;
    daysLeft: number;
    assigneeName: string;
  }>;
}

/** The light grey panel that overlaps the hero (the white widget cards sit on it); the loading skeleton uses the same frame so nothing jumps. */
export const HOME_PANEL = 'relative mx-auto -mt-40 max-w-6xl space-y-6 rounded-modal border border-surface bg-app p-4 shadow-panel sm:p-6 lg:rounded-[2rem] lg:p-8';

/** A white card with a coloured icon, a title and the green "Xem tất cả" link, as on HanoiWork. */
export function Widget({ id, icon, title, href, linkLabel = 'Xem tất cả', children }: { id: string; icon: IconName; title: string; href?: string; linkLabel?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col rounded-card border border-line bg-surface shadow-card">
      <header className="flex items-center gap-2.5 border-b border-line px-5 py-3.5">
        <Icon name={icon} size={20} className="shrink-0 text-link" />
        <h2 id={id} className="min-w-0 flex-1 truncate text-md font-semibold text-ink">{title}</h2>
        {href && <Link href={href} className="shrink-0 text-sm font-medium text-link-alt hover:underline">{linkLabel}</Link>}
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="px-5 py-8 text-center text-sm text-ink-muted">{text}</p>;
}

const weekday = (d: IsoDate) => formatVNDate(d, { weekday: true }).split(',')[0];

function Agenda({ items }: { items: HomeWidgets['upcoming'] }) {
  if (items.length === 0) return <Empty text="Không có sự kiện sắp diễn ra." />;
  return (
    <ul className="divide-y divide-line px-5">
      {items.map((e) => (
        <li key={e.id} className="flex items-start gap-4 py-3.5">
          <div className={cn('w-24 shrink-0 overflow-hidden rounded-control border text-center', e.days === 0 ? 'border-danger' : 'border-line')}>
            <p className={cn('px-1 py-0.5 text-xs font-medium', e.days === 0 ? 'bg-danger text-on-solid' : 'bg-surface-3 text-ink-2')}>{weekday(e.date)}</p>
            <p className="px-1 py-1 text-xs font-semibold whitespace-nowrap tabular-nums text-ink">{formatVNDate(e.date)}</p>
          </div>
          <div className="min-w-0 flex-1 border-l-2 border-link-alt pl-3">
            <p className="text-xs tabular-nums text-ink-muted">{e.time}{e.days === 0 ? ' · Hôm nay' : ` · Còn ${e.days} ngày`}</p>
            <Link href={`/events/${e.id}/plan`} className="mt-0.5 block font-semibold leading-snug text-ink hover:text-link">{e.name}</Link>
            <p className="mt-0.5 truncate text-xs text-ink-muted">{[e.location, e.department].filter(Boolean).join(' · ')}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Tasks({ items }: { items: HomeWidgets['tasks'] }) {
  if (items.length === 0) return <Empty text="Không có việc quá hạn hoặc đến hạn trong 7 ngày." />;
  return (
    <ul className="divide-y divide-line px-5">
      {items.map((t) => {
        const late = t.days < 0;
        return (
          <li key={t.stepId} className="flex items-center gap-3 py-3">
            <HomeTaskCheck eventId={t.eventId} stepId={t.stepId} title={t.title} canComplete={t.canComplete} />
            <div className="min-w-0 flex-1">
              <Link href={`/events/${t.eventId}/plan?step=${t.stepId}`} className="block truncate text-sm text-ink hover:text-link">{t.title}</Link>
              <p className="truncate text-xs text-ink-muted">{t.eventName}{t.assignee ? ` · ${t.assignee}` : ' · Chưa phân công'}</p>
            </div>
            <span data-tone={late ? 'red' : 'amber'} className="flex shrink-0 items-center gap-1 text-xs font-medium text-(--tone-fg)">
              <Icon name="flag" size={14} />
              {late ? `Quá hạn ${-t.days} ngày` : t.days === 0 ? 'Hôm nay' : `Còn ${t.days} ngày`}
            </span>
            <span className="w-24 shrink-0 text-right text-sm whitespace-nowrap tabular-nums text-ink-2">{formatVNDate(t.deadline)}</span>
          </li>
        );
      })}
    </ul>
  );
}

function BiddingWidgetBody({ bidding }: { bidding: HomeBiddingDigest }) {
  return (
    <div className="divide-y divide-line">
      <dl className="grid grid-cols-2 gap-3 px-5 py-3 sm:grid-cols-4">
        <div>
          <dt className="text-xs text-ink-muted">Tổng gói đang theo dõi</dt>
          <dd className="text-lg font-semibold tabular-nums text-ink">{bidding.totalPackages}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Đang thực hiện</dt>
          <dd className="text-lg font-semibold tabular-nums text-ink">{bidding.activePackages}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Chậm tiến độ</dt>
          <dd data-tone={bidding.overduePackages > 0 ? 'red' : 'slate'} className="text-lg font-semibold tabular-nums text-(--tone-fg)">
            {bidding.overduePackages}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Đã hoàn thành</dt>
          <dd data-tone="emerald" className="text-lg font-semibold tabular-nums text-(--tone-fg)">{bidding.completedPackages}</dd>
        </div>
      </dl>
      {bidding.upcomingSteps.length === 0 ? (
        <Empty text="Không có gói thầu nào đang chờ xử lý." />
      ) : (
        <ul className="divide-y divide-line px-5">
          {bidding.upcomingSteps.map((s) => {
            const late = s.daysLeft < 0;
            return (
              <li key={`${s.packageId}-${s.stepName}`} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <Link href="/bidding" className="block truncate text-sm font-medium text-ink hover:text-link">{s.stepName}</Link>
                  <p className="truncate text-xs text-ink-muted">{s.packageTitle} · {s.assigneeName}</p>
                </div>
                <span data-tone={late ? 'red' : s.daysLeft <= 3 ? 'amber' : 'slate'} className="flex shrink-0 items-center gap-1 text-xs font-medium text-(--tone-fg)">
                  <Icon name="clock" size={14} />
                  {late ? `Trễ ${-s.daysLeft} ngày` : s.daysLeft === 0 ? 'Hôm nay' : `Còn ${s.daysLeft} ngày`}
                </span>
                <span className="w-24 shrink-0 text-right text-sm whitespace-nowrap tabular-nums text-ink-2">{formatVNDate(s.deadline)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * The platform home content under the hero: a white panel overlapping the banner, with the actor's upcoming events,
 * event tasks, and procurement digest.
 */
export function PlatformHome({
  model,
  widgets,
  bidding,
  notice,
}: {
  model: ShellModel;
  widgets: HomeWidgets | null;
  bidding?: HomeBiddingDigest | null;
  notice?: ReactNode;
}) {
  return (
    <div className={HOME_PANEL}>
      {notice}
      {widgets && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Widget id="home-agenda" icon="calendar" title="Sự kiện sắp tới" href="/events">
            <Agenda items={widgets.upcoming} />
          </Widget>
          <Widget id="home-tasks" icon="list-check" title={`Việc cần xử lý${widgets.overdueTotal + widgets.dueSoonTotal > 0 ? ` (${widgets.overdueTotal + widgets.dueSoonTotal})` : ''}`} href="/events?popup=overdue">
            <Tasks items={widgets.tasks} />
          </Widget>
        </div>
      )}

      {bidding && (
        <Widget id="home-bidding" icon="briefcase" title="Gói thầu cần xử lý" href="/bidding">
          <BiddingWidgetBody bidding={bidding} />
        </Widget>
      )}

      {resolveApps(model).length === 0 && (
        <p className="rounded-card border border-line bg-surface p-4 text-sm text-ink-muted">
          Tài khoản của bạn chưa được cấp quyền vào ứng dụng nào. Liên hệ quản trị viên để được phân quyền.
        </p>
      )}
    </div>
  );
}
