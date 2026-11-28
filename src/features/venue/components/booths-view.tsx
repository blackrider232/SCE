'use client';

import { useState } from 'react';
import {
  Badge, Button, DataTable, downloadXlsx, EmptyState, FilterBar, PrintLink, RowMenu, SectionCard, StatStrip, StatusBadge, useDialogs, useToast, xlsxSheet,
} from '@/components/ui';
import { useCommand } from '@/core/commands';
import { fileDateStamp, formatVNDate } from '@/core/dates';
import { fileNameStem } from '@/core/text';
import { enumOptions } from '@/core/vocab';
import type { Booth, BoothShift } from '../contract';
import {
  BOOTH_STATUS, boothKpis, boothsByRow, confirmedCompanies, filterBooths, NO_BOOTH_FILTER, officersOnDuty, selfFunded, SHIFT_STATE, shiftsInOrder, shiftState,
  SUBSIDY, subsidyKey, type BoothFilter,
} from '../domain/booths';
import { BoothDialog, ShiftDialog } from './booth-dialogs';
import type { BoothsScreenData, EventRef } from './screen-types';

export type BoothTab = 'floorplan' | 'list' | 'schedule';

/** "Gian hàng hội chợ" (m4b §1.8): the view of the sub-tab the URL names (m4b BUG-38); the figures belong to the floor plan. */
export function BoothsView({ data, tab }: { data: BoothsScreenData; tab: BoothTab }) {
  const [editing, setEditing] = useState<Booth | 'new' | null>(null);
  const codes = data.booths.map((b) => b.code);

  return (
    <div className="space-y-4">
      {tab === 'floorplan' && <BoothFigures data={data} />}
      {tab === 'floorplan' && <Floorplan data={data} onOpen={setEditing} />}
      {tab === 'list' && <BoothList data={data} onOpen={setEditing} />}
      {tab === 'schedule' && <DutySchedule data={data} />}
      {editing && <BoothDialog eventId={data.event.id} booth={editing === 'new' ? null : editing} codes={codes} onClose={() => setEditing(null)} />}
    </div>
  );
}

/**
 * The headline figures, each with one basis said in words: fill is over all booths, companies and subsidies over the
 * booths that have a company (confirmed or under review), so an empty booth's planned policy is never counted.
 */
function BoothFigures({ data }: { data: BoothsScreenData }) {
  const k = boothKpis(data.booths);
  const placed = k.confirmed + k.reviewing;
  return (
    <StatStrip label="Số liệu gian hàng" items={[
      { id: 'fill', label: 'Gian đã chốt', value: k.confirmed, ofTotal: k.total, caption: `Còn trống: ${k.available} • Đang thẩm định: ${k.reviewing}`, progress: k.total > 0 ? { value: k.confirmed, max: k.total } : undefined },
      { id: 'companies', label: 'Doanh nghiệp tham gia', value: confirmedCompanies(data.booths), caption: 'Đơn vị đã chốt gian', href: `/events/${data.event.id}/booths/list` },
      { id: 'subsidy', label: 'Gian được hỗ trợ kinh phí', value: k.fullSubsidy + k.halfSubsidy, ofTotal: placed,
        caption: `Trên ${placed} gian đã có doanh nghiệp • 100%: ${k.fullSubsidy} • 50%: ${k.halfSubsidy} • Tự túc: ${selfFunded(data.booths)}` },
      { id: 'officers', label: 'Cán bộ trực', value: officersOnDuty(data.shifts), caption: `${data.shifts.length} ca trực`, href: `/events/${data.event.id}/booths/schedule` },
    ]} />
  );
}

/** Excel through the kit, Vietnamese labels, text cells (m4b BUG-25). */
async function exportBooths(event: EventRef, booths: ReadonlyArray<Booth>) {
  await downloadXlsx(`DS_GianHang_${fileNameStem(event.name, 40)}_${fileDateStamp()}.xlsx`, [
    xlsxSheet<Booth>({
      name: 'Gian hàng',
      title: { lines: ['Danh sách gian hàng hội chợ', event.name] },
      rows: booths,
      autoFilter: true,
      freezeHeader: true,
      columns: [
        { header: 'Mã gian', width: 10, value: (b) => b.code },
        { header: 'Doanh nghiệp / HTX tham gia', width: 40, value: (b) => b.company },
        { header: 'Sản phẩm trưng bày chính', width: 40, value: (b) => b.products },
        { header: 'Quy cách / Diện tích', width: 24, value: (b) => b.size },
        { header: 'Mức hỗ trợ kinh phí (%)', width: 16, value: (b) => b.subsidyPercent },
        { header: 'Trạng thái gian hàng', width: 22, value: (b) => BOOTH_STATUS[b.status].label },
        { header: 'Người đại diện & hotline', width: 30, value: (b) => b.contact },
        { header: 'Cán bộ SCE trực hỗ trợ', width: 28, value: (b) => b.staff },
      ],
    }),
  ]);
}

function useExport(event: EventRef) {
  const toast = useToast();
  return async (booths: ReadonlyArray<Booth>) => {
    if (booths.length === 0) return toast.warning('Chưa có gian hàng nào để xuất file.');
    await exportBooths(event, booths);
    toast.success('Đã xuất file Excel danh sách gian hàng');
  };
}

function Floorplan({ data, onOpen }: { data: BoothsScreenData; onOpen: (b: Booth | 'new') => void }) {
  const exportAll = useExport(data.event);
  const rows = boothsByRow(data.booths);
  return (
    <SectionCard title="Các dãy gian hàng" icon="map"
      subtitle={`Mỗi ô là một gian tiêu chuẩn 3 m x 3 m = 9 m².${data.canWrite ? ' Bấm vào ô để sửa thông tin gian.' : ''}`}
      actions={
        <>
          <Button variant="secondary" icon="file-spreadsheet" onClick={() => void exportAll(data.booths)}>Xuất Excel</Button>
          <PrintLink href={`/events/${data.event.id}/booths/print`} label="In mặt bằng" />
          {data.canWrite && <Button icon="plus" onClick={() => onOpen('new')}>Thêm gian hàng</Button>}
        </>
      }>
      {data.booths.length === 0 ? (
        <EmptyState icon="store" title="Chưa có gian hàng" text={data.canWrite ? 'Thêm gian đầu tiên, ví dụ A01, để dựng mặt bằng.' : 'Cán bộ phụ trách chưa nhập gian hàng.'}
          action={data.canWrite ? <Button icon="plus" onClick={() => onOpen('new')}>Thêm gian hàng</Button> : undefined} />
      ) : (
        <div className="space-y-4">
          <ul aria-label="Chú giải trạng thái" className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            {enumOptions(BOOTH_STATUS).map((o) => <li key={o.value}><StatusBadge registry={BOOTH_STATUS} value={o.value} size="sm" /></li>)}
            <li>Số % ở góc ô là mức hỗ trợ kinh phí</li>
          </ul>
          {rows.map(({ row, booths }) => (
            <section key={row} aria-labelledby={`row-${row}`} className="space-y-2">
              <h3 id={`row-${row}`} className="text-sm font-semibold text-ink">Dãy {row}</h3>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
                {booths.map((b) => {
                  const body = (
                    <>
                      <span className="flex w-full items-center justify-between gap-1">
                        <span className="font-mono text-sm font-semibold text-ink">{b.code}</span>
                        <Badge tone={SUBSIDY[subsidyKey(b.subsidyPercent)].tone}>{b.subsidyPercent}%</Badge>
                      </span>
                      {b.company && <span className="line-clamp-2 w-full text-xs text-ink-2">{b.company}</span>}
                      <span className="mt-auto"><StatusBadge registry={BOOTH_STATUS} value={b.status} size="sm" /></span>
                    </>
                  );
                  const tile = 'flex min-h-24 w-full flex-col items-start gap-1 rounded-control border p-2 text-left';
                  const look = b.status === 'available' ? 'border-dashed border-control-border bg-surface-2' : 'border-control-border bg-surface';
                  const name = `Gian ${b.code}: ${b.company || 'chưa có doanh nghiệp'}, ${BOOTH_STATUS[b.status].label}, ${SUBSIDY[subsidyKey(b.subsidyPercent)].short}`;
                  return (
                    <li key={b.id}>
                      {data.canWrite ? (
                        <button type="button" className={`${tile} ${look} hover:bg-surface-3`} aria-label={`${name}. Bấm để chỉnh sửa`} title={name} onClick={() => onOpen(b)}>{body}</button>
                      ) : (
                        <div className={`${tile} ${look}`} title={name}>{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

const SUBSIDY_FILTERS = [{ value: 'all', label: 'Tất cả mức hỗ trợ' }, ...enumOptions(SUBSIDY).map((o) => ({ value: o.value, label: o.short }))];
const STATUS_FILTERS = [{ value: 'all', label: 'Tất cả trạng thái' }, ...enumOptions(BOOTH_STATUS).map((o) => ({ value: o.value, label: o.label }))];

function BoothList({ data, onOpen }: { data: BoothsScreenData; onOpen: (b: Booth | 'new') => void }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const exportRows = useExport(data.event);
  const [filter, setFilter] = useState<BoothFilter>(NO_BOOTH_FILTER);
  const rows = filterBooths(data.booths, filter);
  const filtered = rows.length !== data.booths.length;
  const remove = async (b: Booth) => {
    const ok = await dialogs.confirm({ title: `Xóa gian hàng ${b.code}?`, text: b.company ? `Doanh nghiệp: ${b.company}` : 'Gian còn trống.', confirmLabel: 'Đồng ý xóa', cancelLabel: 'Hủy', tone: 'danger' });
    if (ok) await run('venue.deleteBooth', { eventId: data.event.id, id: b.id, version: b.version }, { success: 'Đã xóa gian hàng' });
  };

  return (
    <div className="space-y-3">
      <FilterBar
        compact
        search={{ value: filter.q, onChange: (q) => setFilter({ ...filter, q }), placeholder: 'Mã gian, doanh nghiệp, sản phẩm...' }}
        filters={[
          { id: 'status', label: 'Trạng thái', value: filter.status, options: STATUS_FILTERS, onChange: (v) => setFilter({ ...filter, status: v as BoothFilter['status'] }) },
          { id: 'subsidy', label: 'Hỗ trợ kinh phí', value: filter.subsidy, options: SUBSIDY_FILTERS, onChange: (v) => setFilter({ ...filter, subsidy: v as BoothFilter['subsidy'] }) },
        ]}
        trailing={
          <>
            <Button variant="secondary" icon="file-spreadsheet" onClick={() => void exportRows(rows)}>{filtered ? `Xuất ${rows.length} gian` : 'Xuất Excel'}</Button>
            {data.canWrite && <Button icon="plus" onClick={() => onOpen('new')}>Thêm gian hàng</Button>}
          </>
        }
      />
      <p className="text-sm text-ink-muted" aria-live="polite">{filtered ? `${rows.length} / ${data.booths.length} gian hàng` : `${data.booths.length} gian hàng`}</p>
      <DataTable<Booth>
        rows={rows}
        rowKey={(b) => b.id}
        minWidth="56rem"
        empty={data.booths.length === 0
          ? { icon: 'store', title: 'Chưa có gian hàng nào.', text: data.canWrite ? 'Thêm gian hàng để lập danh sách doanh nghiệp tham gia.' : undefined, action: data.canWrite ? <Button icon="plus" onClick={() => onOpen('new')}>Thêm gian hàng</Button> : undefined }
          : { icon: 'search', title: 'Chưa có gian hàng nào phù hợp với điều kiện tìm kiếm.', text: 'Thử từ khóa khác hoặc bỏ bớt bộ lọc.' }}
        columns={[
          {
            id: 'booth', header: 'Gian / doanh nghiệp', sortValue: (b) => b.code, width: '18rem', cell: (b) => (
              <span className="block space-y-1">
                <span className="block"><span className="font-mono font-semibold text-ink">{b.code}</span> <span className="font-semibold text-ink">{b.company || <span className="font-normal text-ink-muted">Chưa có doanh nghiệp</span>}</span></span>
                <StatusBadge registry={BOOTH_STATUS} value={b.status} size="sm" />
              </span>
            ),
          },
          { id: 'products', header: 'Sản phẩm trưng bày', hideOnMobile: true, cell: (b) => b.products || <span className="text-ink-muted">Chưa có</span> },
          { id: 'size', header: 'Diện tích', hideOnMobile: true, cell: (b) => b.size },
          { id: 'subsidy', header: 'Hỗ trợ kinh phí', cell: (b) => <StatusBadge registry={SUBSIDY} value={subsidyKey(b.subsidyPercent)} size="sm" /> },
          { id: 'contact', header: 'Đại diện & hotline', hideOnMobile: true, cell: (b) => b.contact || <span className="text-ink-muted">Chưa có</span> },
          { id: 'staff', header: 'Cán bộ SCE trực', hideOnMobile: true, cell: (b) => b.staff || <span className="text-ink-muted">Chưa phân công</span> },
          ...(data.canWrite ? [{
            id: 'actions', header: 'Thao tác', align: 'right' as const, width: '5rem', cell: (b: Booth) => (
              <RowMenu label={`Thao tác với gian ${b.code}`} items={[
                { id: 'edit', label: 'Sửa gian hàng', icon: 'pencil', onSelect: () => onOpen(b) },
                { id: 'delete', label: 'Xóa gian hàng', icon: 'trash', tone: 'danger', onSelect: () => void remove(b) },
              ]} />
            ),
          }] : []),
        ]}
      />
    </div>
  );
}

function DutySchedule({ data }: { data: BoothsScreenData }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const [editing, setEditing] = useState<BoothShift | 'new' | null>(null);
  const shifts = shiftsInOrder(data.shifts);
  const remove = async (s: BoothShift) => {
    const ok = await dialogs.confirm({ title: `Xóa ca trực của ${s.officerName}?`, text: `${s.shiftLabel} ngày ${formatVNDate(s.shiftDate)}.`, confirmLabel: 'Đồng ý xóa', cancelLabel: 'Hủy', tone: 'danger' });
    if (ok) await run('venue.deleteShift', { eventId: data.event.id, id: s.id, version: s.version }, { success: 'Đã xóa ca trực' });
  };
  const add = data.canWrite ? <Button icon="plus" onClick={() => setEditing('new')}>Thêm ca trực</Button> : undefined;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-72 text-sm text-ink-2">
          {shifts.length > 0 ? `${shifts.length} ca trực, ${officersOnDuty(data.shifts)} cán bộ. ` : ''}
          <span className="text-ink-muted">Cán bộ trực xử lý vướng mắc về điện, nước, an ninh và kết nối giao thương trong suốt hội chợ (Phụ lục III, mục 9).</span>
        </p>
        {shifts.length > 0 && add}
      </div>
      <DataTable<BoothShift>
        rows={shifts}
        rowKey={(s) => s.id}
        empty={{ icon: 'clock', title: 'Chưa phân công ca trực', text: data.canWrite ? 'Thêm ca đầu tiên: ngày, khung giờ, cán bộ và dãy gian phụ trách.' : 'Cán bộ phụ trách chưa phân công ca trực.', action: add }}
        columns={[
          { id: 'when', header: 'Ca trực', width: '13rem', cell: (s) => <span><span className="font-semibold text-ink">{formatVNDate(s.shiftDate, { weekday: true })}</span><span className="block text-xs text-ink-muted">{s.shiftLabel}</span></span> },
          { id: 'officer', header: 'Cán bộ', cell: (s) => <span><span className="text-ink">{s.officerName}</span><span className="block text-xs text-ink-muted">{s.department}</span></span> },
          { id: 'phone', header: 'Hotline', hideOnMobile: true, width: '9rem', cell: (s) => s.phone ? <span className="tabular-nums">{s.phone}</span> : <span className="text-ink-muted">Chưa có</span> },
          { id: 'zone', header: 'Khu vực', hideOnMobile: true, width: '9rem', cell: (s) => s.zone || <span className="text-ink-muted">Chưa phân</span> },
          { id: 'state', header: 'Trạng thái', width: '9rem', cell: (s) => <StatusBadge registry={SHIFT_STATE} value={shiftState(s, data.today)} size="sm" /> },
          ...(data.canWrite ? [{
            id: 'actions', header: 'Thao tác', align: 'right' as const, width: '5rem', cell: (s: BoothShift) => (
              <RowMenu label={`Thao tác với ca trực của ${s.officerName}`} items={[
                { id: 'edit', label: 'Sửa ca trực', icon: 'pencil', onSelect: () => setEditing(s) },
                { id: 'delete', label: 'Xóa ca trực', icon: 'trash', tone: 'danger', onSelect: () => void remove(s) },
              ]} />
            ),
          }] : []),
        ]}
      />
      {editing && <ShiftDialog eventId={data.event.id} eventDate={data.event.eventDate} shift={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
