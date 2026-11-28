'use client';

// "Gói thầu & ngân sách" (m6 §1.6): packages typed by hand and labelled so
// (decision 15, BUG-32), add, edit and delete behind a confirm, a signed saving
// per row and in total with one formatter (BUG-35/37), the totals of the rows
// shown (dự toán, giá trúng, tiết kiệm, gói vượt dự toán) and an .xlsx export.

import { useMemo, useState } from 'react';
import {
  Badge, Button, DataTable, Dialog, FilterBar, Form, FormField, MenuButton, MoneyInput, RowMenu, Select, StatStrip, StatusBadge, TextInput, downloadXlsx, useDialogs, useZodForm,
  xlsxSheet, type Column, type StatItem,
} from '@/components/ui';
import { newId, type EventId, type Vnd } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { fileDateStamp, formatVNDate } from '@/core/dates';
import { fileNameStem, foldVi, formatVnd } from '@/core/text';
import type { BiddingPackage } from '../contract';
import { biddingTotals, biddingTotalsSentence, formatPercent2, savingsLabel, savingsPercent, type BiddingTotals } from '../domain/figures';
import { BIDDING_DEPARTMENTS, BIDDING_STATUS, BIDDING_STATUSES, nextPackageCode, packageFields, type PackageDraft } from '../domain/schemas';
import type { ReportsScreenData } from '../domain/screen';

function Saving({ p }: { p: BiddingPackage }) {
  if (p.winningPrice === null) return <span className="text-sm italic text-ink-muted">Chưa có giá trúng</span>;
  const rate = savingsPercent(p.budget, p.winningPrice);
  if (rate === null) return <span className="text-sm text-ink-muted">Chưa có</span>;
  return rate >= 0
    ? <span className="text-sm font-semibold tabular-nums text-success-ink">{formatPercent2(rate)}</span>
    : <span className="text-sm font-semibold tabular-nums text-danger-ink">Vượt {formatPercent2(-rate)}</span>;
}

function exportedSaving(p: BiddingPackage): string {
  if (p.winningPrice === null) return 'Chưa có giá trúng';
  const rate = savingsPercent(p.budget, p.winningPrice);
  return rate === null ? 'Chưa có' : savingsLabel(rate);
}

/** The totals of the rows the table shows: the table's footer, one meaning per figure (ui-rules L3). */
function totalsStrip(t: BiddingTotals, all: number): StatItem[] {
  const rate = t.savingsPercent;
  return [
    { id: 'budget', label: 'Tổng dự toán', value: formatVnd(t.budget, { compact: true }), caption: t.packages === all ? `${t.packages} gói thầu` : `${t.packages}/${all} gói theo bộ lọc` },
    {
      id: 'winning', label: 'Giá trúng thầu', value: t.awarded === 0 ? 'Chưa có' : formatVnd(t.winning, { compact: true }),
      caption: t.awarded === 0 ? 'Chưa gói nào có giá trúng' : `${t.awarded} gói, trên dự toán ${formatVnd(t.awardedBudget, { compact: true })}`,
    },
    {
      id: 'savings', label: 'Tiết kiệm so với dự toán', value: rate === null ? 'Chưa có' : savingsLabel(rate),
      tone: rate !== null && rate < 0 ? 'red' : undefined,
      caption: rate === null ? 'Tính trên các gói đã có giá trúng' : `${t.savings >= 0 ? 'Tiết kiệm' : 'Vượt'} ${formatVnd(Math.abs(t.savings) as Vnd)}`,
    },
    {
      id: 'over', label: 'Gói vượt dự toán', value: t.overBudget, tone: t.overBudget > 0 ? 'red' : undefined,
      caption: t.overBudget > 0 ? 'Giá trúng cao hơn dự toán của gói' : 'Không có gói nào vượt',
    },
  ];
}

const ALL = 'all';

export function BiddingTab({ data }: { data: ReportsScreenData }) {
  const { event, can, packages, linkedBidPackages = [] } = data;
  const run = useCommand();
  const dialogs = useDialogs();
  const [editing, setEditing] = useState<BiddingPackage | 'new' | null>(null);
  const totals = biddingTotals(packages);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(ALL);
  const shown = useMemo(() => {
    const q = foldVi(query.trim());
    return packages.filter((p) =>
      (status === ALL || p.status === status) && (!q || [p.code, p.name, p.contractor ?? '', p.department].some((t) => foldVi(t).includes(q))));
  }, [packages, query, status]);

  const remove = async (p: BiddingPackage) => {
    const ok = await dialogs.confirm({ title: `Xóa gói thầu ${p.code}?`, text: 'Có thể hoàn tác ngay sau khi xóa.', confirmLabel: 'Xóa gói thầu', tone: 'danger' });
    if (ok) await run('reports.deletePackage', { eventId: event.id, id: p.id, version: p.version }, { success: `Đã xóa gói thầu ${p.code}` });
  };

  const exportXlsx = () =>
    downloadXlsx(`GoiThau_${fileNameStem(event.name, 40)}_${fileDateStamp(data.now)}`, [
      xlsxSheet<BiddingPackage>({
        name: 'Gói thầu',
        title: { lines: [`Danh sách gói thầu (số liệu nhập tay): ${event.name}`] },
        columns: [
          { header: 'Mã gói thầu', width: 16, value: (p) => p.code },
          { header: 'Tên gói thầu', width: 48, value: (p) => p.name },
          { header: 'Phòng phụ trách', width: 30, value: (p) => p.department },
          { header: 'Dự toán (đồng)', width: 18, value: (p) => p.budget },
          { header: 'Giá trúng thầu (đồng)', width: 20, value: (p) => p.winningPrice },
          { header: 'Tiết kiệm / vượt dự toán', width: 22, value: (p) => exportedSaving(p) },
          { header: 'Nhà thầu', width: 36, value: (p) => p.contractor ?? 'Chưa chọn' },
          { header: 'Tiến độ hợp đồng', width: 26, value: (p) => p.status },
        ],
        rows: packages,
        footer: { lines: [biddingTotalsSentence(totals)] },
        autoFilter: true,
        freezeHeader: true,
      }),
    ]);

  const columns: Column<BiddingPackage>[] = [
    {
      id: 'code', header: 'Gói thầu', sortValue: (p) => p.code,
      cell: (p) => (
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium break-words text-ink">{p.name}</p>
          <p className="font-mono text-xs text-ink-muted">{p.code}</p>
          <p className="text-xs text-ink-muted md:hidden">Dự toán {formatVnd(p.budget)} • Trúng {p.winningPrice === null ? 'chưa có' : formatVnd(p.winningPrice)}</p>
        </div>
      ),
    },
    { id: 'dept', header: 'Phòng phụ trách', hideOnMobile: true, cell: (p) => <span className="text-sm text-ink-2">{p.department}</span> },
    { id: 'budget', header: 'Dự toán', align: 'right', width: '9rem', hideOnMobile: true, sortValue: (p) => p.budget, cell: (p) => <span className="text-sm tabular-nums text-ink">{formatVnd(p.budget)}</span> },
    { id: 'winning', header: 'Giá trúng thầu', align: 'right', width: '9.5rem', hideOnMobile: true, sortValue: (p) => p.winningPrice ?? -1, cell: (p) => <span className="text-sm tabular-nums text-ink">{p.winningPrice === null ? '' : formatVnd(p.winningPrice)}</span> },
    { id: 'saving', header: 'Tiết kiệm / vượt', align: 'right', width: '8.5rem', cell: (p) => <Saving p={p} /> },
    { id: 'contractor', header: 'Nhà thầu', hideOnMobile: true, cell: (p) => (p.contractor ? <span className="text-sm break-words text-ink-2">{p.contractor}</span> : <span className="text-sm italic text-ink-muted">Chưa chọn</span>) },
    { id: 'status', header: 'Tiến độ hợp đồng', width: '10rem', hideOnMobile: true, cell: (p) => <StatusBadge registry={BIDDING_STATUS} value={p.status} size="sm" /> },
    ...(can.write
      ? [{
          id: 'action', header: 'Thao tác', align: 'right' as const, width: '5.5rem',
          cell: (p: BiddingPackage) => (
            <RowMenu label={`Thao tác với gói thầu ${p.code}`} items={[
              { id: 'edit', label: 'Sửa gói thầu', icon: 'pencil', onSelect: () => setEditing(p) },
              { id: 'delete', label: 'Xóa gói thầu', icon: 'trash', tone: 'danger', onSelect: () => void remove(p) },
            ]} />
          ),
        }]
      : []),
  ];

  return (
    <div className="space-y-4">
      {linkedBidPackages.length > 0 && (
        <section className="space-y-3 rounded-card border border-line bg-surface p-4 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="linked-bidding-heading" className="text-sm font-semibold text-ink">
                Gói thầu liên kết từ Quản lý đấu thầu ({linkedBidPackages.length})
              </h2>
              <p className="text-xs text-ink-muted">Số liệu tiến độ và giá gói thầu cập nhật trực tiếp từ phân hệ Quản lý đấu thầu.</p>
            </div>
            <Button variant="ghost" icon="external-link" href="/bidding">Mở Quản lý đấu thầu</Button>
          </div>
          <div role="region" aria-labelledby="linked-bidding-heading" tabIndex={0} className="overflow-x-auto rounded-control border border-line">
            <table className="w-full min-w-160 border-collapse text-left text-sm">
              <thead className="border-b border-line bg-surface-2 text-xs text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Gói thầu / Nhiệm vụ</th>
                  <th className="px-3 py-2 font-medium">Phụ trách</th>
                  <th className="px-3 py-2 font-medium">Tiến độ &amp; bước hiện tại</th>
                  <th className="px-3 py-2 text-right font-medium">Dự toán</th>
                  <th className="px-3 py-2 text-right font-medium">Giá trúng / Nhà thầu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {linkedBidPackages.map((lp) => (
                  <tr key={lp.id} className="hover:bg-surface-2">
                    <td className="px-3 py-2.5 align-top">
                      <p className="font-medium text-ink">{lp.name}</p>
                      <p className="text-xs text-ink-muted">{lp.missionTitle}</p>
                      {lp.biddingMethod && <p className="text-xs text-ink-muted">{lp.biddingMethod}</p>}
                    </td>
                    <td className="px-3 py-2.5 align-top text-xs text-ink-2">
                      <p>{lp.ownerName}</p>
                      {lp.department && <p className="text-ink-muted">{lp.department}</p>}
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      <div className="flex items-center gap-2">
                        <Badge tone={lp.completed ? 'emerald' : lp.overdueSteps > 0 ? 'red' : 'blue'}>
                          {lp.doneSteps}/{lp.totalSteps} bước
                        </Badge>
                        {lp.overdueSteps > 0 && <Badge tone="red">Trễ {lp.overdueSteps}</Badge>}
                      </div>
                      {lp.currentStepName && (
                        <p className="mt-1 text-xs text-ink-muted">
                          {lp.currentStepName}{lp.nextDeadline ? ` · hạn ${formatVNDate(lp.nextDeadline)}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right align-top tabular-nums text-ink">
                      {lp.budget === null ? '—' : formatVnd(lp.budget)}
                    </td>
                    <td className="px-3 py-2.5 text-right align-top">
                      <p className="whitespace-nowrap tabular-nums text-ink">{lp.winningBid === null ? '—' : formatVnd(lp.winningBid)}</p>
                      {lp.contractor && <p className="text-xs text-ink-muted">{lp.contractor}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {packages.length > 0 && <StatStrip compact label="Tổng hợp gói thầu" items={totalsStrip(biddingTotals(shown), packages.length)} />}
      <FilterBar
        compact
        search={{ value: query, onChange: setQuery, placeholder: 'Mã, tên gói, nhà thầu, phòng', label: 'Tìm gói thầu' }}
        filters={[{ id: 'status', label: 'Tiến độ hợp đồng', value: status, onChange: setStatus, options: [{ value: ALL, label: 'Tất cả' }, ...STATUS_OPTIONS] }]}
        trailing={
          <>
            {can.write && <Button icon="plus" onClick={() => setEditing('new')}>Thêm gói thầu</Button>}
            {packages.length > 0 && (
              <MenuButton label="Xuất" icon="download" items={[{ id: 'xlsx', label: 'Excel (.xlsx)', icon: 'file-spreadsheet', onSelect: () => void exportXlsx() }]} />
            )}
          </>
        }
      />
      <DataTable
        rows={shown}
        columns={columns}
        rowKey={(p) => p.id}
        rowTone={(p) => (p.winningPrice !== null && p.winningPrice > p.budget ? 'red' : null)}
        empty={packages.length > 0
          ? { icon: 'search', title: 'Không có gói thầu phù hợp', text: 'Thử từ khóa hoặc tiến độ hợp đồng khác.' }
          : { icon: 'file-spreadsheet', title: 'Chưa có gói thầu nhập tay', text: can.write ? 'Bấm "Thêm gói thầu" để nhập gói thầu phục vụ sự kiện hoặc gắn sự kiện từ Quản lý đấu thầu.' : undefined }}
      />
      <p className="text-xs text-ink-muted">Các gói thầu chính thức có gắn sự kiện được đồng bộ tự động ở bảng trên; danh sách bên dưới dùng để theo dõi bổ sung riêng trong báo cáo sự kiện.</p>
      {editing && <PackageDialog eventId={event.id} year={Number(data.today.slice(0, 4))} codes={packages.map((p) => p.code)} pkg={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

const DEPT_OPTIONS = BIDDING_DEPARTMENTS.map((d) => ({ value: d, label: d }));
const STATUS_OPTIONS = BIDDING_STATUSES.map((s) => ({ value: s, label: s }));

function PackageDialog({ eventId, year, codes, pkg, onClose }: { eventId: EventId; year: number; codes: ReadonlyArray<string>; pkg: BiddingPackage | null; onClose: () => void }) {
  const run = useCommand();
  const form = useZodForm(packageFields, {
    defaultValues: pkg
      ? { code: pkg.code, name: pkg.name, department: pkg.department, budget: pkg.budget, winningPrice: pkg.winningPrice ?? undefined, contractor: pkg.contractor ?? '', status: pkg.status }
      : { code: nextPackageCode(codes, year), name: '', department: BIDDING_DEPARTMENTS[0], contractor: '', status: 'Đang thẩm định hồ sơ' },
  });
  const submit = async (draft: PackageDraft) => {
    const done = pkg
      ? await run('reports.updatePackage', { eventId, id: pkg.id, version: pkg.version, draft }, { success: `Đã cập nhật gói thầu ${draft.code}` })
      : await run('reports.createPackage', { eventId, id: newId<'BiddingPackage'>(), draft }, { success: `Đã thêm gói thầu ${draft.code}` });
    if (done) onClose();
  };
  return (
    <Dialog open onClose={onClose} icon="file-spreadsheet" size="lg" title={pkg ? `Sửa gói thầu ${pkg.code}` : 'Thêm gói thầu (nhập tay)'} subtitle="Số liệu nhập tay, không đồng bộ từ hệ thống Quản lý Đấu thầu" dirty={form.formState.isDirty}>
      <Form form={form} onSubmit={submit} className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Mã gói thầu" name="code" required hint="Không trùng trong sự kiện">
            <TextInput name="code" autoComplete="off" />
          </FormField>
          <FormField label="Phòng phụ trách" name="department" required>
            <Select name="department" options={DEPT_OPTIONS} />
          </FormField>
        </div>
        <FormField label="Tên gói thầu" name="name" required>
          <TextInput name="name" />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Dự toán phê duyệt" name="budget" required suffix="đồng">
            <MoneyInput name="budget" />
          </FormField>
          <FormField label="Giá trúng thầu" name="winningPrice" suffix="đồng" hint="Để trống khi chưa có. Cao hơn dự toán sẽ báo là vượt dự toán.">
            <MoneyInput name="winningPrice" />
          </FormField>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Nhà thầu thực hiện" name="contractor">
            <TextInput name="contractor" placeholder="Để trống khi chưa chọn" />
          </FormField>
          <FormField label="Tiến độ hợp đồng" name="status" required>
            <Select name="status" options={STATUS_OPTIONS} />
          </FormField>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="check" loading={form.formState.isSubmitting}>Lưu gói thầu</Button>
        </div>
      </Form>
    </Dialog>
  );
}
