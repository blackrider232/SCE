'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Button, EmptyState, FilterBar, MenuButton, StatStrip, Tabs, downloadBlob, downloadXlsx, useToast, xlsxSheet } from '@/components/ui';
import { useCalendar, useSettings } from '@/core/auth';
import { DEPARTMENTS, EVENT_TYPES, enumOptions, type DepartmentName, type EventType } from '@/core/vocab';
import { dashboardStats, filterSummaries, NO_FILTER, sortSummaries, summarize, type PlanFilter, type StatusFilter } from '../domain/dashboard';
import { eventsCsv, EXPORT_COLUMNS, exportFileStem } from '../domain/export';
import { EventList } from './event-list';
import { KpiDialog, type KpiPopup } from './kpi-dialogs';
import { PlanProvider, usePlan, type PlanScreenData } from './plan-context';

/** The status views along the top of the list, in the order they are looked for. */
const STATUS_VIEWS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'preparing', label: 'Đang chuẩn bị' },
  { value: 'dday_today', label: 'Hôm nay diễn ra' },
  { value: 'daily_report', label: 'Báo cáo hằng ngày' },
  { value: 'has_overdue', label: 'Có việc quá hạn' },
  { value: 'completed', label: 'Đã hoàn thành' },
];
const TYPE_OPTIONS = [{ value: 'all', label: 'Tất cả' }, ...enumOptions(EVENT_TYPES).map((o) => ({ value: o.value, label: o.short }))];
const DEPT_OPTIONS = [{ value: 'all', label: 'Tất cả' }, ...DEPARTMENTS.filter((d) => d.canChairEvents).map((d) => ({ value: d.name, label: d.shortName }))];

export function EventsDashboard({ data, initialPopup }: { data: PlanScreenData; initialPopup: KpiPopup | null }) {
  return (
    <PlanProvider data={data}>
      <Dashboard initialPopup={initialPopup} />
    </PlanProvider>
  );
}

function Dashboard({ initialPopup }: { initialPopup: KpiPopup | null }) {
  const { data, today } = usePlan();
  const cal = useCalendar();
  const settings = useSettings();
  const router = useRouter();
  const toast = useToast();
  const summaries = useMemo(() => sortSummaries(data.plans.map((p) => summarize(cal, p, today, settings)), today), [data.plans, cal, today, settings]);
  const [filter, setFilter] = useState<PlanFilter>(NO_FILTER);
  const [page, setPage] = useState(0);
  const [popup, setPopup] = useState<KpiPopup | null>(initialPopup);
  const visible = useMemo(() => filterSummaries(summaries, filter), [summaries, filter]);
  const stats = dashboardStats(summaries);

  const changeFilter = (patch: Partial<PlanFilter>) => {
    setFilter({ ...filter, ...patch });
    setPage(0);
  };
  const closePopup = () => {
    setPopup(null);
    if (initialPopup) router.replace('/events', { scroll: false });
  };
  const openEvent = (eventId: string) => {
    setPopup(null);
    router.push(`/events/${eventId}/overview`);
  };
  const exportXlsx = async () => {
    if (visible.length === 0) return toast.info('Chưa có dữ liệu sự kiện để xuất Excel.');
    const rows = visible.map((v) => v.summary);
    await downloadXlsx(exportFileStem(), [xlsxSheet({ name: 'Tiến độ sự kiện', title: { lines: ['BÁO CÁO TIẾN ĐỘ TỔ CHỨC SỰ KIỆN', settings.agencyName] }, columns: EXPORT_COLUMNS, rows, freezeHeader: true, autoFilter: true })]);
  };
  const exportCsv = () => {
    if (visible.length === 0) return toast.info('Chưa có dữ liệu sự kiện để xuất.');
    downloadBlob(eventsCsv(visible.map((v) => v.summary)), `${exportFileStem()}.csv`);
  };
  const filtered = filter.q.trim() !== '' || filter.type !== 'all' || filter.department !== 'all' || filter.status !== 'all';
  const canCreate = data.createDepartments.length > 0;

  return (
    <div className="space-y-4">
      <StatStrip
        label="Số liệu tiến độ sự kiện"
        items={[
          { id: 'upcoming', label: 'Sự kiện sắp tới', value: stats.upcomingEvents, caption: `Trên tổng ${stats.totalEvents} sự kiện`, onClick: () => setPopup('all') },
          {
            id: 'daily', label: 'Cần báo cáo hằng ngày', value: stats.dailyReport, tone: stats.dailyReport > 0 ? 'amber' : undefined,
            caption: `Diễn ra trong ${settings.dailyReportThresholdDays} ngày làm việc tới`, onClick: () => setPopup('daily'),
          },
          {
            id: 'completed', label: 'Bước việc hoàn thành', value: stats.upcomingDone, ofTotal: stats.upcomingSteps, caption: 'Của các sự kiện sắp tới',
            progress: { value: stats.upcomingDone, max: stats.upcomingSteps }, onClick: () => setPopup('completed'),
          },
          {
            id: 'overdue', label: 'Việc quá hạn', value: stats.overdueSteps, tone: stats.overdueSteps > 0 ? 'rose' : undefined,
            caption: 'Bước việc chưa xong đã qua hạn chót', onClick: () => setPopup('overdue'),
          },
        ]}
      />

      <FilterBar
        search={{ value: filter.q, onChange: (q) => changeFilter({ q }), placeholder: 'Tên sự kiện, nhóm việc, bước việc, cán bộ, ghi chú...' }}
        filters={[
          { id: 'type', label: 'Loại hình', value: filter.type, options: TYPE_OPTIONS, onChange: (v) => changeFilter({ type: v as 'all' | EventType }) },
          { id: 'dept', label: 'Phòng chủ trì', value: filter.department, options: DEPT_OPTIONS, onChange: (v) => changeFilter({ department: v as 'all' | DepartmentName }) },
        ]}
        trailing={
          <>
            {canCreate && <Button icon="plus" href="/events/new">Tạo sự kiện</Button>}
            <MenuButton label="Xuất" icon="download" items={[
              { id: 'xlsx', label: 'Xuất Excel', icon: 'file-spreadsheet', onSelect: () => void exportXlsx() },
              { id: 'csv', label: 'Xuất CSV', icon: 'download', onSelect: exportCsv },
              { id: 'print', label: 'In tổng hợp (A4)', icon: 'printer', href: '/events/summary' },
            ]} />
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 max-w-full">
          <Tabs
            variant="segmented"
            value={filter.status}
            onChange={(status) => changeFilter({ status: status as StatusFilter })}
            items={STATUS_VIEWS.map((o) => ({ id: o.value, label: o.label, count: filterSummaries(summaries, { ...filter, status: o.value }).length }))}
          />
        </div>
        <p className="flex items-center gap-2 text-sm text-ink-muted" aria-live="polite">
          {visible.length}/{summaries.length} sự kiện
          {filtered && <Button variant="ghost" icon="x" onClick={() => changeFilter(NO_FILTER)}>Xóa bộ lọc</Button>}
        </p>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-card border border-line bg-surface">
          <EmptyState
            icon="calendar-check"
            title={summaries.length === 0 ? 'Chưa có sự kiện nào' : 'Không tìm thấy sự kiện nào'}
            text={summaries.length === 0 ? 'Bấm Tạo sự kiện để bắt đầu lập kế hoạch.' : 'Điều chỉnh từ khóa tìm kiếm hoặc bộ lọc.'}
            action={summaries.length === 0 && canCreate ? undefined
              : filtered ? <Button variant="secondary" onClick={() => changeFilter(NO_FILTER)}>Xóa bộ lọc</Button> : undefined}
          />
        </div>
      ) : (
        <EventList visible={visible} page={page} onPage={setPage} />
      )}

      {popup && <KpiDialog popup={popup} summaries={summaries} onClose={closePopup} onOpen={openEvent} />}
    </div>
  );
}
