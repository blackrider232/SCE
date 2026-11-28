'use client';

// "Tổng hợp" (m6 §1.7): the area's headline figures, once, as one strip
// (ui-rules L3), each computed (BUG-38/40), then one bar per task group of
// the event, whatever their number, with an empty state when the event has
// none (BUG-38/39).

import { Alert, EmptyState, ProgressBar, SectionCard, StatStrip, type StatItem } from '@/components/ui';
import { formatVnd } from '@/core/text';
import { biddingTotals, savingsLabel, type DashboardFigures } from '../domain/figures';
import type { ReportsScreenData } from '../domain/screen';
import { reportsHref } from './reports-screen';

function headline(data: ReportsScreenData, f: DashboardFigures): StatItem[] {
  const eventId = data.event.id;
  const overBudget = biddingTotals(data.packages).overBudget;
  const notDue = f.stepsTotal - f.stepsDone - f.overdueSteps;
  const rate = f.biddingSavingsPercent;
  return [
    {
      id: 'progress', label: 'Tiến độ công việc', value: `${f.progressPercent}%`, href: `/events/${eventId}/plan`,
      tone: f.overdueSteps > 0 ? 'red' : undefined,
      caption: `Xong: ${f.stepsDone}/${f.stepsTotal} • Quá hạn: ${f.overdueSteps} • Chưa đến hạn: ${notDue}`,
    },
    {
      id: 'invites', label: 'Thư mời so với định mức', value: f.guestsInvited, ofTotal: f.guestQuota, href: `/events/${eventId}/guests`,
      tone: f.quotaReached ? 'emerald' : undefined,
      caption: f.quotaReached ? 'Đạt định mức' : `Còn thiếu ${f.guestQuota - f.guestsInvited} • định mức ${f.guestQuotaPercent}% của ${f.guestTarget} đại biểu`,
    },
    {
      id: 'savings', label: 'Gói thầu so với dự toán', value: rate === null ? 'Chưa có' : savingsLabel(rate), href: reportsHref(eventId, 'bidding'),
      tone: overBudget > 0 || (rate !== null && rate < 0) ? 'red' : undefined,
      caption: [
        f.packagesAwarded > 0
          ? `${f.packagesAwarded}/${f.packages} gói có giá trúng: ${formatVnd(f.biddingWinning, { compact: true })} trên dự toán ${formatVnd(f.biddingAwardedBudget, { compact: true })}`
          : `Tổng dự toán ${formatVnd(f.biddingBudget, { compact: true })} • Chưa có giá trúng thầu`,
        overBudget > 0 ? `${overBudget} gói vượt dự toán` : '',
      ].filter(Boolean).join(' • '),
    },
    { id: 'media', label: 'Tin bài truyền thông', value: f.clippings, href: reportsHref(eventId, 'media'), caption: 'Báo chí và truyền hình' },
    {
      id: 'booths', label: 'Gian hàng đã chốt', value: f.boothsConfirmed, ofTotal: f.boothsTotal, href: `/events/${eventId}/booths`,
      caption: f.boothsTotal === 0 ? 'Sự kiện chưa có gian hàng' : `Đang thẩm định: ${f.boothsReviewing}`,
    },
  ];
}

export function DashboardTab({ data }: { data: ReportsScreenData }) {
  const f = data.figures;
  return (
    <div className="space-y-4">
      {f === null ? (
        <Alert tone="warning" title="Số liệu tổng hợp chưa sẵn sàng">
          Chưa đọc được dữ liệu của phân hệ {data.missing.join(', ')}. Các số liệu tổng hợp sẽ hiển thị khi phân hệ hoạt động.
        </Alert>
      ) : (
        <StatStrip compact label="Số liệu tổng hợp của sự kiện" items={headline(data, f)} />
      )}
      <SectionCard title="Tiến độ theo nhóm công việc" subtitle={`${data.groups.length} nhóm công việc của sự kiện`} icon="layers">
        {data.groups.length === 0 ? (
          <EmptyState icon="list-check" title="Sự kiện chưa có nhóm công việc" text="Áp dụng quy trình chuẩn ở mục Tiến độ để có các nhóm công việc." />
        ) : (
          <ul className="space-y-3">
            {data.groups.map((g) => (
              <li key={g.id} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
                  <span className="min-w-0 break-words text-ink">{g.name}</span>
                  <span className="tabular-nums text-ink-2">{g.done}/{g.total} bước • {g.percent}%</span>
                </div>
                <ProgressBar value={g.done} max={Math.max(g.total, 1)} label={g.name} compact />
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
