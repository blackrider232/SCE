'use client';

// "Báo cáo & Tổng kết" (m6 §1.1): one sub-tab per route. The event header,
// switcher and sub-tab bar belong to the event layout (ui-rules 15). Headline
// figures live on the "Tổng hợp" tab only (ui-rules L3); every other tab shows
// just the numbers of its own list. Every number is computed (BUG-09/11/22/37).

import { formatCountdown } from '@/core/dates';
import type { DailyReportState } from '../domain/figures';
import type { ReportsScreenData } from '../domain/screen';
import { BiddingTab } from './bidding-tab';
import { DailyTab } from './daily-tab';
import { DashboardTab } from './dashboard-tab';
import { MediaTab } from './media-tab';
import { OfficialTab } from './official-tab';

export type ReportsTab = 'daily' | 'official' | 'media' | 'bidding' | 'dashboard';

/** 'Còn 8 ngày làm việc', 'Hôm nay', 'Đã diễn ra 2 ngày trước': the shared countdown wording. */
export function stateText(s: DailyReportState): string {
  if (s.kind === 'event_day') return formatCountdown({ kind: 'today' });
  if (s.kind === 'past') return formatCountdown({ kind: 'past', calendarDays: s.calendarDays });
  return formatCountdown({ kind: 'future', calendarDays: s.calendarDays, workdays: s.workdays });
}

/** The sub-tabs' own URLs, for figures that open the list they count. */
export const reportsHref = (eventId: string, tab: ReportsTab) => `/events/${eventId}/reports${tab === 'daily' ? '' : `/${tab}`}`;

export function ReportsScreen({ data, tab }: { data: ReportsScreenData; tab: ReportsTab }) {
  return (
    <div className="space-y-4">
      {tab === 'daily' && <DailyTab data={data} />}
      {tab === 'official' && <OfficialTab data={data} />}
      {tab === 'media' && <MediaTab data={data} />}
      {tab === 'bidding' && <BiddingTab data={data} />}
      {tab === 'dashboard' && <DashboardTab data={data} />}
    </div>
  );
}
