'use client';

// "Check-in" (m5 §1.3): three headline figures, then the toolbar (a search a
// scanner can type into, two filters, the scan button and a "Thêm" menu), then
// the guest table with one action per row. On a phone the scan button is a
// bar fixed to the bottom of the screen, so the search and the first guests
// are the first things under the tabs (ui-rules L7).

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Badge, Button, DataTable, FilterBar, Icon, MenuButton, RowMenu, StatStrip, StatusBadge, useToast, type Column, type RowMenuItem } from '@/components/ui';
import { parseScannedCode } from '@/core/checkin-code';
import { foldVi } from '@/core/text';
import { GUEST_GROUPS, RSVP, enumOptions } from '@/core/vocab';
import type { RosterEntry } from '@/features/guests';
import { filterDesk, formatAt, liveKpis, NO_DESK_FILTER, type DeskFilter } from '../domain/desk';
import type { LiveScreenData } from '../domain/screen';
import { useDesk } from './desk-actions';
import type { LiveOpen } from './live-status';
import { QrScannerGuide } from './qr-scanner-guide';

const STATUS_FILTER = [
  { value: 'all', label: 'Tất cả' },
  { value: 'checked_in', label: 'Đã đến' },
  { value: 'not_yet', label: 'Chưa đến' },
];
const GROUP_FILTER = [
  { value: 'all', label: 'Tất cả nhóm' },
  { value: 'VIP', label: 'Đại biểu VIP' },
  ...enumOptions(GUEST_GROUPS).map((o) => ({ value: o.value, label: o.label })),
];

/** Every value is React text: markup in a guest's name shows as typed (m5 BUG-12, BUG-14). */
function GuestCell({ g, now }: { g: RosterEntry; now: LiveScreenData['now'] }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="flex items-center gap-1 font-semibold text-ink">
        {g.isVip && <span className="text-warning-ink" title="Đại biểu VIP"><Icon name="star" size={14} /></span>}
        <span className="break-words">{g.name}</span>
      </p>
      {g.rsvpStatus === 'substituted' && g.substituteName && <p className="text-xs italic text-warning-ink">Người thay: {g.substituteName}</p>}
      <p className="text-xs text-ink-muted md:hidden">{[g.title || 'Đại biểu', g.organization].filter(Boolean).join(' • ')}</p>
      <div className="flex flex-wrap items-center gap-1">
        {g.rsvpStatus === 'declined' && <StatusBadge registry={RSVP} value="declined" size="sm" />}
        {g.rsvpSource === 'walk_in' && <Badge tone="blue">Phát sinh</Badge>}
        <span className="md:hidden"><StatusBadge registry={GUEST_GROUPS} value={g.group} size="sm" /></span>
        {g.seatCode && <span className="font-mono text-xs font-semibold text-ink md:hidden">Ghế {g.seatCode}</span>}
        {g.checkedInAt && <span className="md:hidden"><Badge tone="emerald" icon="circle-check">Đã đến {formatAt(g.checkedInAt, now)}</Badge></span>}
      </div>
      {g.phone && <p className="flex items-center gap-1 text-xs text-ink-muted"><Icon name="phone" size={12} />{g.phone}</p>}
    </div>
  );
}

interface Props {
  data: LiveScreenData;
  /** What the actor may do; `data.can` is already emptied while offline. */
  can: LiveScreenData['can'];
  online: boolean;
  onOpen: (open: LiveOpen) => void;
}

export function CheckinDesk({ data, can: allowed, online, onOpen }: Props) {
  const { roster, now, can, event, staff, incidents } = data;
  const desk = useDesk();
  const toast = useToast();
  const router = useRouter();
  const [filter, setFilter] = useState<DeskFilter>(NO_DESK_FILTER);
  const rows = useMemo(() => filterDesk(roster, filter), [roster, filter]);
  const k = liveKpis(roster, event.targetGuests, staff, incidents);

  /** Enter: a scanned or typed code goes to the scanner path (exact match); otherwise one visible match is checked in (BUG-11). */
  const onEnter = async (typed: string) => {
    const q = typed.trim();
    if (!q || !can.checkIn) return;
    if (parseScannedCode(q).kind !== 'invalid') {
      await desk.scan(q);
      setFilter((f) => ({ ...f, q: '' }));
    } else if (rows.length === 1) {
      await desk.checkIn(rows[0]!);
      setFilter((f) => ({ ...f, q: '' }));
    } else {
      toast.info(rows.length === 0 ? 'Không tìm thấy đại biểu phù hợp.' : `Có ${rows.length} đại biểu khớp. Bấm "Check-in" ở đúng dòng.`);
    }
  };

  const menu = (g: RosterEntry): RowMenuItem[] => [
    g.giftGivenAt
      ? { id: 'gift-off', label: 'Bỏ ghi nhận phát quà', icon: 'x', onSelect: () => void desk.setGift(g, false) }
      : { id: 'gift-on', label: 'Đã phát túi quà & tài liệu', icon: 'check', disabled: !g.checkedInAt, onSelect: () => void desk.setGift(g, true) },
    { id: 'cancel', label: 'Hủy check-in', icon: 'undo', tone: 'danger', disabled: !g.checkedInAt, onSelect: () => void desk.cancel(g) },
  ];

  const more: RowMenuItem[] = [
    ...(allowed.walkIn ? [{ id: 'walkin', label: 'Khách phát sinh', icon: 'users' as const, disabled: !online, onSelect: () => onOpen('walkin') }] : []),
    ...(allowed.manage ? [{ id: 'incident', label: 'Báo sự cố', icon: 'siren' as const, disabled: !online, onSelect: () => onOpen('incident') }] : []),
    // The print toolbar's "Đóng" closes its tab, so the car passes open in a new one.
    { id: 'car-pass', label: 'In thẻ xe VIP', icon: 'printer', onSelect: () => void window.open(`/events/${event.id}/live/car-pass`, '_blank', 'noopener') },
    { id: 'refresh', label: 'Tải lại số liệu', icon: 'refresh', onSelect: () => router.refresh() },
  ];

  const columns: Column<RosterEntry>[] = [
    { id: 'name', header: 'Đại biểu', cell: (g) => <GuestCell g={g} now={now} />, sortValue: (g) => foldVi(g.name), width: 'minmax(11rem, 1.3fr)' },
    {
      id: 'org', header: 'Chức danh & cơ quan', hideOnMobile: true, sortValue: (g) => foldVi(g.organization), width: 'minmax(8rem, 1fr)',
      cell: (g) => <div className="min-w-0 text-sm"><p className="font-medium break-words text-ink-2">{g.title || 'Đại biểu'}</p><p className="break-words text-ink-muted">{g.organization}</p></div>,
    },
    { id: 'group', header: 'Nhóm', hideOnMobile: true, width: '7.5rem', cell: (g) => <StatusBadge registry={GUEST_GROUPS} value={g.group} size="sm" /> },
    { id: 'seat', header: 'Ghế', hideOnMobile: true, width: '5.5rem', sortValue: (g) => g.seatCode ?? '~', cell: (g) => (g.seatCode ? <span className="font-mono text-sm font-semibold text-ink">{g.seatCode}</span> : <span className="text-sm whitespace-nowrap text-ink-muted">Chưa xếp</span>) },
    { id: 'banquet', header: 'Suất tiệc', hideOnMobile: true, width: '5.5rem', cell: (g) => (g.hasBanquet ? <Badge tone="amber">Có</Badge> : <span className="text-sm whitespace-nowrap text-ink-muted">Không</span>) },
    { id: 'gift', header: 'Túi quà', hideOnMobile: true, width: '6.5rem', cell: (g) => (g.giftGivenAt ? <Badge tone="blue" icon="check">Đã phát</Badge> : <span className="text-sm whitespace-nowrap text-ink-muted">Chưa phát</span>) },
    {
      id: 'time', header: 'Giờ check-in', hideOnMobile: true, width: '8rem', sortValue: (g) => g.checkedInAt ?? '~',
      cell: (g) => (g.checkedInAt ? <span className="inline-flex items-center gap-1 text-sm font-semibold text-success-ink"><Icon name="circle-check" size={14} />{formatAt(g.checkedInAt, now)}</span> : <span className="text-sm whitespace-nowrap text-ink-muted">Chưa đến</span>),
    },
    ...(can.checkIn
      ? [{
          id: 'action', header: 'Thao tác', align: 'right' as const, width: '10rem',
          cell: (g: RosterEntry) => (
            <div className="flex items-center justify-end gap-1">
              {!g.checkedInAt && <Button variant="secondary" icon="check" onClick={() => void desk.checkIn(g)}>Check-in</Button>}
              <RowMenu label={`Thao tác với ${g.name}`} items={menu(g)} />
            </div>
          ),
        }]
      : []),
  ];

  const vipLeft = Math.max(0, k.vipTotal - k.vipCheckedIn);
  return (
    <div className="space-y-2.5 max-md:pb-20">
      <div className="max-md:hidden">
        <StatStrip
          compact
          label="Số liệu check-in"
          items={[
            {
              id: 'checked-in', label: 'Đã check-in', value: k.checkedIn, ofTotal: k.expected,
              caption: `${k.expected - k.checkedIn} khách tham dự chưa đến${event.targetGuests > 0 ? ` • mục tiêu ${event.targetGuests} khách` : ''}`,
            },
            {
              id: 'vip', label: 'VIP đã có mặt', value: k.vipCheckedIn, ofTotal: k.vipTotal,
              caption: vipLeft > 0 ? `${vipLeft} VIP chưa đến` : k.vipTotal > 0 ? 'Đủ VIP' : 'Không có khách VIP',
              onClick: () => setFilter({ ...NO_DESK_FILTER, group: 'VIP' }),
            },
            {
              id: 'incidents', label: 'Sự cố đang mở', value: k.openIncidents, tone: k.urgentOpen > 0 ? 'rose' : undefined,
              caption: k.urgentOpen > 0 ? `${k.urgentOpen} sự cố khẩn cấp` : 'Không có sự cố khẩn cấp',
              href: `/events/${event.id}/live/incidents`,
            },
          ]}
        />
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2 md:hidden">
        <span>Đã check-in <span className="font-semibold tabular-nums text-ink">{k.checkedIn}/{k.expected}</span></span>
        <span>VIP <span className="font-semibold tabular-nums text-ink">{k.vipCheckedIn}/{k.vipTotal}</span></span>
        <span><span className="font-semibold tabular-nums text-ink">{k.openIncidents}</span> sự cố đang mở</span>
      </p>

      <FilterBar
        compact
        search={{
          value: filter.q, onChange: (q) => setFilter({ ...filter, q }), onSubmit: (q) => void onEnter(q),
          label: 'Tìm hoặc quét mã', placeholder: 'Tên, cơ quan, số điện thoại hoặc mã thẻ (Enter để check-in)',
        }}
        filters={[
          { id: 'status', label: 'Trạng thái', value: filter.status, options: STATUS_FILTER, onChange: (v) => setFilter({ ...filter, status: v as DeskFilter['status'] }) },
          { id: 'group', label: 'Nhóm khách', value: filter.group, options: GROUP_FILTER, onChange: (v) => setFilter({ ...filter, group: v as DeskFilter['group'] }) },
        ]}
        trailing={
          <div className="flex items-center gap-2 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:border-t max-md:border-line max-md:bg-surface max-md:p-3 max-md:shadow-pop max-md:*:first:flex-1">
            {allowed.checkIn && <Button icon="qr-code" disabled={!online} onClick={() => onOpen('scan')}>Quét mã QR check-in</Button>}
            <MenuButton label="Thêm" icon="ellipsis" items={more} />
          </div>
        }
      />

      <QrScannerGuide />

      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(g) => g.id}
        rowTone={(g) => (g.checkedInAt ? 'emerald' : null)}
        empty={
          roster.length === 0
            ? { icon: 'users', title: 'Sự kiện chưa có đại biểu', text: 'Thêm khách mời ở mục Khách mời, hoặc chọn "Thêm" rồi "Khách phát sinh" để tiếp nhận đại biểu tại chỗ.' }
            : { icon: 'search', title: 'Không tìm thấy đại biểu phù hợp', text: 'Thử từ khóa khác, hoặc chọn "Thêm" rồi "Khách phát sinh" để tiếp nhận đại biểu mới.' }
        }
      />
    </div>
  );
}
