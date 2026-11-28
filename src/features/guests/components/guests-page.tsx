'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  Button, DataTable, FilterBar, IconButton, MenuButton, RowMenu, StatStrip, StatusBadge, useDialogs, useToast, type Column, type RowMenuItem, type StatItem,
} from '@/components/ui';
import { useSettings } from '@/core/auth';
import { useCommand } from '@/core/commands';
import { BatchImportDialog } from '@/features/directory';
import { foldVi } from '@/core/text';
import { GUEST_GROUPS, INVITE, RSVP, SEND_METHOD, enumOptions, isAttending, type GuestGroup, type RsvpStatus } from '@/core/vocab';
import type { Guest, RosterEntry } from '../contract';
import { NO_FILTER, filterGuests, guestKpis, isBanquetGuest, printSets, quotaProgress, type GuestFilter } from '../domain/roster';
import type { GuestScreenData, KpiPopup } from '../domain/screen';
import { BanquetCell, GROUP_FILTER, GroupCell, NameCell, OrgCell, RSVP_FILTER, RsvpCell, SeatCell, useGuestExport } from './cells';
import { GuestFormDialog } from './guest-form';
import { KpiDialog } from './kpi-dialogs';

const RSVP_ORDER: Readonly<Record<RsvpStatus, number>> = { confirmed: 0, substituted: 1, pending: 2, declined: 3 };
const GROUP_ORDER = Object.fromEntries(Object.keys(GUEST_GROUPS).map((g, i) => [g, i])) as Record<GuestGroup, number>;

/**
 * The list views the figures open: each keeps exactly the rows its figure counts, so "6 đã gửi thư mời" is the 6 rows
 * the list then shows (ui-rules L3).
 */
type View = 'all' | 'vip' | 'invited' | 'notInvited' | 'attending' | 'seated' | 'unseated' | 'checkedIn' | 'noEmail' | 'banquet';
const VIEWS: ReadonlyArray<{ value: View; label: string; keep: (g: RosterEntry) => boolean }> = [
  { value: 'all', label: 'Tất cả khách mời', keep: () => true },
  { value: 'vip', label: 'Đại biểu VIP', keep: (g) => g.isVip },
  { value: 'invited', label: 'Đã gửi thư mời', keep: (g) => g.inviteStatus !== 'pending' },
  { value: 'notInvited', label: 'Chưa gửi thư mời', keep: (g) => g.inviteStatus === 'pending' },
  { value: 'attending', label: 'Đã xác nhận tham dự', keep: (g) => isAttending(g.rsvpStatus) },
  { value: 'seated', label: 'Đã xếp ghế', keep: (g) => g.seatCode !== null },
  { value: 'unseated', label: 'Chưa xếp ghế (trừ báo vắng)', keep: (g) => g.seatCode === null && g.rsvpStatus !== 'declined' },
  { value: 'checkedIn', label: 'Đã check-in', keep: (g) => g.checkedInAt !== null },
  { value: 'noEmail', label: 'Gửi thư điện tử, chưa có email', keep: (g) => g.sendMethod === 'email' && !g.email },
  { value: 'banquet', label: 'Dự tiệc', keep: isBanquetGuest },
];
const keepOf = (v: View) => VIEWS.find((x) => x.value === v)!.keep;
const count = (roster: ReadonlyArray<RosterEntry>, v: View) => roster.filter(keepOf(v)).length;

/** Row actions: RSVP changes, then delete (one transition function on the server, m4a B18). */
export function useGuestActions(eventId: GuestScreenData['event']['id']) {
  const run = useCommand();
  const dialogs = useDialogs();
  const setRsvp = async (g: RosterEntry, rsvpStatus: RsvpStatus) => {
    let substituteName: string | undefined;
    if (rsvpStatus === 'substituted') {
      const name = await dialogs.prompt({ title: 'Cử người đi thay', label: 'Họ tên và chức vụ người đi thay', defaultValue: g.substituteName, required: true, confirmLabel: 'Lưu' });
      if (name === null) return;
      substituteName = name.trim();
    }
    await run('guests.update', { eventId, id: g.id, version: g.version, patch: { rsvpStatus, ...(substituteName ? { substituteName } : {}) } }, { success: `Đã cập nhật phản hồi: ${g.name}` });
  };
  const setVip = async (g: RosterEntry, isVip: boolean) => {
    await run('guests.update', { eventId, id: g.id, version: g.version, patch: { isVip } }, { success: isVip ? `Đã đánh dấu VIP: ${g.name}` : `Đã bỏ đánh dấu VIP: ${g.name}` });
  };
  const remove = async (g: RosterEntry) => {
    const ok = await dialogs.confirm({
      title: `Xóa khách mời ${g.name}?`,
      text: 'Khách mời bị xóa khỏi danh sách và ghế đã xếp được giải phóng. Có thể hoàn tác ngay sau khi xóa.',
      confirmLabel: 'Đồng ý xóa',
      tone: 'danger',
    });
    if (ok) await run('guests.delete', { eventId, id: g.id, version: g.version }, { success: 'Đã xóa khách mời khỏi danh sách' });
  };
  const menu = (g: RosterEntry): RowMenuItem[] => [
    { id: 'vip-toggle', label: g.isVip ? 'Bỏ đánh dấu VIP' : 'Đánh dấu Đại biểu VIP', icon: 'star', onSelect: () => void setVip(g, !g.isVip) },
    ...enumOptions(RSVP).map((o) => ({ id: `rsvp-${o.value}`, label: `Phản hồi: ${o.short}`, icon: 'check' as const, disabled: o.value === g.rsvpStatus && o.value !== 'substituted', onSelect: () => void setRsvp(g, o.value) })),
    { id: 'delete', label: 'Xóa khách mời', icon: 'trash', tone: 'danger', onSelect: () => void remove(g) },
  ];
  return { menu };
}

/** The statuses a selection can be moved to in one go; "Người thay" needs a name per guest, so it stays a row action. */
const BULK_RSVP: ReadonlyArray<RsvpStatus> = ['confirmed', 'pending', 'declined'];

/** Bulk actions over the selected rows, each one existing command per guest. */
function useBulkActions(eventId: GuestScreenData['event']['id'], clear: () => void) {
  const run = useCommand();
  const dialogs = useDialogs();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const each = async (rows: ReadonlyArray<RosterEntry>, call: (g: RosterEntry) => Promise<unknown>) => {
    setBusy(true);
    let done = 0;
    try {
      for (const g of rows) if ((await call(g)) !== undefined) done += 1;
    } finally {
      setBusy(false);
    }
    return done;
  };
  const setRsvp = async (selected: ReadonlyArray<RosterEntry>, status: RsvpStatus) => {
    const rows = selected.filter((g) => g.rsvpStatus !== status);
    if (rows.length === 0) return toast.info(`Các khách đã chọn đều đang ở trạng thái "${RSVP[status].short}".`);
    if (status === 'declined') {
      const ok = await dialogs.confirm({
        title: `Ghi nhận ${rows.length} khách báo vắng?`,
        text: 'Ghế đã xếp của các khách này sẽ được giải phóng.',
        confirmLabel: 'Ghi nhận báo vắng',
        tone: 'warning',
      });
      if (!ok) return;
    }
    const done = await each(rows, (g) => run('guests.update', { eventId, id: g.id, version: g.version, patch: { rsvpStatus: status } }));
    if (done > 0) toast.success(`Đã chuyển ${done} khách sang "${RSVP[status].short}"`);
    clear();
  };
  const setVip = async (selected: ReadonlyArray<RosterEntry>, isVip: boolean) => {
    const rows = selected.filter((g) => g.isVip !== isVip);
    if (rows.length === 0) return toast.info(isVip ? 'Các khách đã chọn đều đang là Đại biểu VIP.' : 'Các khách đã chọn đều chưa đánh dấu VIP.');
    const done = await each(rows, (g) => run('guests.update', { eventId, id: g.id, version: g.version, patch: { isVip } }));
    if (done > 0) toast.success(isVip ? `Đã đánh dấu VIP cho ${done} đại biểu` : `Đã bỏ đánh dấu VIP cho ${done} đại biểu`);
    clear();
  };
  const remove = async (selected: ReadonlyArray<RosterEntry>) => {
    const ok = await dialogs.confirm({
      title: `Xóa ${selected.length} khách mời đã chọn?`,
      text: 'Các khách mời bị xóa khỏi danh sách và ghế đã xếp được giải phóng. Nút Hoàn tác khôi phục lần lượt từng khách.',
      confirmLabel: `Xóa ${selected.length} khách`,
      tone: 'danger',
    });
    if (!ok) return;
    const done = await each(selected, (g) => run('guests.delete', { eventId, id: g.id, version: g.version }));
    if (done > 0) toast.success(`Đã xóa ${done} khách mời khỏi danh sách`);
    clear();
  };
  return { busy, setRsvp, setVip, remove };
}

export function GuestsPage({ data, initialPopup }: { data: GuestScreenData; initialPopup: KpiPopup | null }) {
  const settings = useSettings();
  const router = useRouter();
  const [filter, setFilter] = useState<GuestFilter>(NO_FILTER);
  const [view, setView] = useState<View>('all');
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [editing, setEditing] = useState<Guest | 'new' | null>(null);
  const [popup, setPopup] = useState<KpiPopup | null>(initialPopup);
  const { event, roster, canWrite } = data;
  // The contacts come with the page only for ?import=1; the route keys this page on it, so a fresh visit opens the dialog.
  const [importing, setImporting] = useState(data.directoryContacts !== null);
  const guestsHref = `/events/${event.id}/guests`;
  const closeImport = () => {
    setImporting(false);
    router.replace(guestsHref, { scroll: false });
  };
  const { menu } = useGuestActions(event.id);
  const bulk = useBulkActions(event.id, () => setSelected(new Set()));
  const { exportList, busy: exporting } = useGuestExport(data);

  const kpis = guestKpis(roster, event.targetGuests);
  const quota = quotaProgress(kpis.total, event.targetGuests, settings);
  const vip = useMemo(() => new Set(data.vipSeats), [data.vipSeats]);
  const sets = printSets(roster, (code) => vip.has(code));
  const rows = useMemo(() => filterGuests(roster, filter).filter(keepOf(view)), [roster, filter, view]);
  const filtered = view !== 'all' || filter.q !== '' || filter.group !== 'all' || filter.rsvp !== 'all';
  // Deleted or reloaded rows drop out of the selection by themselves.
  const selectedRows = roster.filter((g) => selected.has(g.id));
  const withEmail = selectedRows.filter((g) => g.email);

  const closePopup = () => {
    setPopup(null);
    if (initialPopup) router.replace(guestsHref, { scroll: false });
  };
  /** A figure shows its own rows: every other filter is cleared so the list and the figure agree. */
  const show = (next: View, rsvp: GuestFilter['rsvp'] = 'all') => {
    setFilter({ ...NO_FILTER, rsvp });
    setView(next);
  };

  const invited = count(roster, 'invited');
  const checkedIn = count(roster, 'checkedIn');
  const noEmail = count(roster, 'noEmail');
  const stats: StatItem[] = [
    {
      id: 'total', label: 'Khách mời', value: kpis.total, ofTotal: quota.quota,
      caption: `${quota.reached ? `Đủ chỉ tiêu (${quota.percent}%)` : `Cần mời thêm ${quota.missing} khách`} · chỉ tiêu ${quota.percentOfTarget}% của ${quota.target}`,
      progress: { value: Math.min(kpis.total, quota.quota), max: Math.max(quota.quota, 1) },
      onClick: () => show('all'),
    },
    { id: 'invited', label: 'Đã gửi thư mời', value: invited, caption: `${kpis.total - invited} chưa gửi`, onClick: () => show('invited') },
    { id: 'attending', label: 'Đã xác nhận', value: kpis.attending, tone: 'emerald', caption: `${kpis.substituted} ${RSVP.substituted.short.toLowerCase()} · ${kpis.declined} ${RSVP.declined.short.toLowerCase()}`, onClick: () => show('attending') },
    { id: 'pending', label: RSVP.pending.short, value: kpis.pending, onClick: () => show('all', 'pending') },
    { id: 'seated', label: 'Đã xếp ghế', value: kpis.seated, caption: `${count(roster, 'unseated')} chưa xếp`, onClick: () => show('seated') },
    // On the event day check-in is what people watch; before it, the missing addresses are what blocks the mail-out.
    ...(checkedIn > 0
      ? [{ id: 'checkedIn', label: 'Đã check-in', value: checkedIn, ofTotal: kpis.attending, onClick: () => show('checkedIn') }]
      : noEmail > 0
        ? [{ id: 'noEmail', label: 'Chưa có email', value: noEmail, tone: 'amber' as const, caption: 'Gửi thư điện tử nhưng thiếu địa chỉ', onClick: () => show('noEmail') }]
        : []),
  ];

  const columns: Column<RosterEntry>[] = [
    { id: 'name', header: 'Họ và tên', cell: (g) => <NameCell g={g} />, sortValue: (g) => foldVi(g.name), width: 'minmax(12rem, 1.3fr)' },
    { id: 'org', header: 'Chức danh, cơ quan', cell: (g) => <OrgCell g={g} notes />, sortValue: (g) => foldVi(g.organization), hideOnMobile: true, width: 'minmax(12rem, 1.4fr)' },
    { id: 'group', header: 'Nhóm', cell: (g) => <GroupCell g={g} />, sortValue: (g) => GROUP_ORDER[g.group], hideOnMobile: true, width: '7.5rem' },
    {
      id: 'invite', header: 'Thư mời', hideOnMobile: true, width: '8.5rem', sortValue: (g) => g.inviteStatus,
      cell: (g) => (
        <div className="space-y-0.5">
          <StatusBadge registry={INVITE} value={g.inviteStatus} size="sm" />
          <p className="text-xs text-ink-muted">{SEND_METHOD[g.sendMethod].short}</p>
        </div>
      ),
    },
    { id: 'rsvp', header: 'Phản hồi', cell: (g) => <RsvpCell g={g} />, sortValue: (g) => RSVP_ORDER[g.rsvpStatus], width: '7.5rem' },
    { id: 'banquet', header: 'Tiệc', cell: (g) => <BanquetCell g={g} />, align: 'center', hideOnMobile: true, width: '7rem' },
    { id: 'seat', header: 'Ghế', cell: (g) => <SeatCell g={g} linked={data.canSeeSeating} />, sortValue: (g) => g.seatCode ?? '~', align: 'center', hideOnMobile: true, width: '6rem' },
    ...(canWrite
      ? [{
          id: 'actions', header: 'Thao tác', align: 'right' as const, width: '6rem',
          cell: (g: RosterEntry) => (
            <div className="flex justify-end gap-1">
              <IconButton icon="pencil" label={`Sửa ${g.name}`} onClick={() => setEditing(g)} />
              <RowMenu label={`Thao tác với ${g.name}`} items={menu(g)} />
            </div>
          ),
        }]
      : []),
  ];

  const canSelect = canWrite || data.canSendInvitations;
  const bulkBar = selectedRows.length > 0 && (
    <>
      {data.canSendInvitations && (
        withEmail.length > 0
          ? <Button variant="secondary" icon="mail" href={`/events/${event.id}/invitations?guests=${withEmail.map((g) => g.id).join(',')}`}>{`Gửi thư mời (${withEmail.length})`}</Button>
          : <Button variant="secondary" icon="mail" disabled>Chưa có email để gửi</Button>
      )}
      {canWrite && (
        <MenuButton
          label="Đổi phản hồi"
          icon="check"
          items={BULK_RSVP.map((s) => ({ id: s, label: RSVP[s].short, disabled: bulk.busy, onSelect: () => void bulk.setRsvp(selectedRows, s) }))}
        />
      )}
      {canWrite && (
        <MenuButton
          label="Đánh dấu VIP"
          icon="star"
          items={[
            { id: 'vip-on', label: 'Đánh dấu Đại biểu VIP', icon: 'star', disabled: bulk.busy, onSelect: () => void bulk.setVip(selectedRows, true) },
            { id: 'vip-off', label: 'Bỏ đánh dấu VIP', icon: 'x', disabled: bulk.busy, onSelect: () => void bulk.setVip(selectedRows, false) },
          ]}
        />
      )}
      {canWrite && <Button variant="ghost" icon="trash" loading={bulk.busy} onClick={() => void bulk.remove(selectedRows)}>Xóa</Button>}
      <Button variant="ghost" icon="x" onClick={() => setSelected(new Set())}>Bỏ chọn</Button>
    </>
  );

  const headerActions = (
    <>
      <Button variant="secondary" icon="printer" href={`${guestsHref}/namecards`}>Biển tên & thẻ</Button>
      {canWrite && data.canReadDirectory && <Button variant="secondary" icon="contact" href={`${guestsHref}?import=1`}>Nhập từ danh bạ</Button>}
      <MenuButton
        label="Xuất"
        icon="download"
        items={[
          { id: 'xlsx-all', label: `Excel: toàn bộ danh sách (${kpis.total})`, icon: 'file-spreadsheet', disabled: exporting, onSelect: () => void exportList() },
          { id: 'xlsx-shown', label: `Excel: danh sách đang lọc (${rows.length})`, icon: 'file-spreadsheet', disabled: exporting || !filtered, onSelect: () => void exportList(rows) },
        ]}
      />
      {canWrite && <Button icon="plus" onClick={() => setEditing('new')}>Thêm khách mời</Button>}
    </>
  );

  const vipCount = count(roster, 'vip');
  const emptyRoster = roster.length === 0;
  return (
    <div className="space-y-2.5">
      {!emptyRoster && <StatStrip compact label="Số liệu khách mời" items={stats} trailing={selectedRows.length === 0 ? headerActions : undefined} />}

      <FilterBar
        compact
        search={{ value: filter.q, onChange: (q) => setFilter({ ...filter, q }), placeholder: 'Tìm họ tên, chức danh, cơ quan, điện thoại...' }}
        filters={[
          { id: 'group', label: 'Nhóm', value: filter.group, options: GROUP_FILTER, onChange: (v) => setFilter({ ...filter, group: v as GuestFilter['group'] }) },
          { id: 'rsvp', label: 'Phản hồi', value: filter.rsvp, options: RSVP_FILTER, onChange: (v) => setFilter({ ...filter, rsvp: v as GuestFilter['rsvp'] }) },
          { id: 'view', label: 'Hiển thị', value: view, options: VIEWS.map(({ value, label }) => ({ value, label })), onChange: (v) => setView(v as View) },
        ]}
        trailing={
          <>
            {!emptyRoster && (
              <Button
                type="button"
                variant={view === 'vip' ? 'primary' : 'secondary'}
                icon="star"
                pressed={view === 'vip'}
                onClick={() => setView(view === 'vip' ? 'all' : 'vip')}
              >
                {`Đại biểu VIP (${vipCount})`}
              </Button>
            )}
            {emptyRoster && headerActions}
          </>
        }
      />
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(g) => g.id}
        numbered
        stickyHeader
        selection={canSelect ? { selected, onChange: setSelected } : undefined}
        toolbar={
          bulkBar ||
          (filtered ? (
            <div className="flex items-center gap-2 text-xs text-ink-muted" aria-live="polite">
              <span>{`Đang hiển thị ${rows.length} / ${kpis.total} khách mời`}</span>
              <Button variant="ghost" icon="x" onClick={() => show('all')}>Bỏ lọc</Button>
            </div>
          ) : undefined)
        }
        empty={
          emptyRoster
            ? {
                icon: 'users',
                title: 'Chưa có khách mời trong danh sách',
                text: canWrite ? 'Thêm từng khách mời, hoặc nhập nhiều khách cùng lúc từ danh bạ.' : 'Sự kiện chưa có khách mời nào.',
                action: canWrite ? <Button icon="plus" variant="secondary" onClick={() => setEditing('new')}>Thêm khách mời</Button> : undefined,
              }
            : { icon: 'search', title: 'Không tìm thấy khách mời nào phù hợp.', text: 'Thử từ khóa khác hoặc bỏ bớt bộ lọc.', action: <Button variant="secondary" onClick={() => show('all')}>Bỏ lọc</Button> }
        }
      />

      {editing && <GuestFormDialog eventId={event.id} guest={editing === 'new' ? null : editing} lookup={data.canReadDirectory} onClose={() => setEditing(null)} />}
      {importing && data.directoryContacts && <BatchImportDialog eventId={event.id} eventName={event.name} contacts={data.directoryContacts} onClose={closeImport} />}
      {popup && (
        <KpiDialog
          popup={popup}
          data={data}
          sets={sets}
          onClose={closePopup}
          onAdd={canWrite ? () => { setPopup(null); setEditing('new'); } : undefined}
        />
      )}
    </div>
  );
}
