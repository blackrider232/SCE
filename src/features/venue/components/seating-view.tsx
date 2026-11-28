'use client';

import { useMemo, useState } from 'react';
import {
  Alert, Badge, Button, cn, DataTable, EmptyState, FilterBar, IconButton, MenuButton, PrintLink, ProgressBar, SectionCard, StatusBadge, useDialogs, useToast,
} from '@/components/ui';
import type { GuestId, SeatCode } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { matchesQuery } from '@/core/text';
import { GUEST_GROUPS, isAttending, RSVP } from '@/core/vocab';
import type { EventHall, HallTemplate, HallZone } from '../contract';
import {
  formatCount, hallCapacity, normalizeHallLayoutConfig, orphanSeats, resizeSeatLayout, seatCodes, seatLayoutRows,
  suggestSeat, ZONE_COLORS, ZONE_GROUPS, zoneOccupancy, zoneOfSeat,
} from '../domain/halls';
import { AutoAssignDialog, ChangeHallDialog, ZonesDialog } from './hall-dialogs';
import { BalconyRail, RearFoyerStrip, StageHeader, WallFixtureStrip } from './hall-schematic';
import type { SeatGuestView, SeatingScreenData } from './screen-types';
import { SeatDialog, seatCandidates } from './seat-dialog';
import { ZoneBadge } from './zone-badge';

type Open = { kind: 'seat'; code: SeatCode; preselect?: SeatGuestView } | { kind: 'hall' } | { kind: 'zones' } | { kind: 'auto' };

/** The hall's display name: the template it was copied from, or a plain label when that template is gone (m4b BUG-11, BUG-12). */
export function hallTitle(hall: EventHall, templates: ReadonlyArray<HallTemplate>): { name: string; location: string; template: HallTemplate | null } {
  const template = templates.find((t) => t.id === hall.templateId) ?? null;
  return template
    ? { name: template.name, location: template.location, template }
    : { name: 'Hội trường riêng của sự kiện (mẫu gốc không còn trong danh mục)', location: '', template: null };
}

/** "Sơ đồ chỗ ngồi" (m4b §1.4): legend, stage & fixtures, floor filter, zones of seat buttons, and the guest finder. */
export function SeatingView({ data }: { data: SeatingScreenData }) {
  const { event, hall, templates, seats, guests, canWrite, canAdminHalls } = data;
  const run = useCommand();
  const dialogs = useDialogs();
  const toast = useToast();
  const [open, setOpen] = useState<Open | null>(null);
  const [floorFilter, setFloorFilter] = useState<'all' | number>('all');
  const roster = guests.ready ? guests.value : null;
  const byId = useMemo(() => new Map((roster ?? []).map((g) => [g.id, g])), [roster]);
  const occupantOf = useMemo(() => new Map(seats.map((s) => [s.seatCode, s.guestId])), [seats]);
  const seatOf = useMemo(() => new Map(seats.map((s) => [s.guestId, s.seatCode])), [seats]);
  const interactive = canWrite && roster !== null;
  const close = () => setOpen(null);

  const notReady = !guests.ready && (
    <Alert tone="warning" title="Danh sách khách mời chưa sẵn sàng">
      Sơ đồ hiển thị các ghế đã xếp nhưng chưa có tên đại biểu. Xếp chỗ, tự động xếp và tìm đại biểu mở khi phân hệ Khách mời hoạt động.
    </Alert>
  );

  if (!hall) {
    return (
      <div className="space-y-4">
        {notReady}
        <SectionCard title="Hội trường của sự kiện" icon="building">
          <EmptyState icon="building" title="Sự kiện chưa chọn hội trường"
            text={canWrite ? 'Chọn một hội trường mẫu để tạo sơ đồ chỗ ngồi cho sự kiện.' : 'Cán bộ phụ trách sự kiện chưa chọn hội trường.'}
            action={canWrite && templates.length > 0 ? <Button icon="building" onClick={() => setOpen({ kind: 'hall' })}>Chọn hội trường</Button> : undefined} />
          {canWrite && templates.length === 0 && <Alert tone="info">Danh mục hội trường mẫu đang trống. Liên hệ quản trị viên để thêm hội trường.</Alert>}
        </SectionCard>
        {open?.kind === 'hall' && <ChangeHallDialog event={event} hall={null} templates={templates} seats={seats} onClose={close} />}
      </div>
    );
  }

  const { name, location, template } = hallTitle(hall, templates);
  const capacity = hallCapacity(hall.zones);
  const occupancy = zoneOccupancy(hall, seats, new Set());
  const seatedInHall = occupancy.reduce((n, z) => n + z.assigned, 0);
  const orphans = orphanSeats(hall, seats);
  const guestName = (id: GuestId) => byId.get(id)?.name ?? 'đại biểu';
  const layoutConfig = normalizeHallLayoutConfig(hall.layoutConfig, hall.zones);
  const unpartitioned = hall.zones.every((z) => z.assignedGroup === 'all' && !z.vipZone);
  const twoOrMoreFloors = layoutConfig.floors.length > 1;
  const activeFloor = floorFilter === 'all' || !layoutConfig.floors.some((f) => f.level === floorFilter) ? 'all' : floorFilter;
  const visibleFloors = activeFloor === 'all' ? layoutConfig.floors : layoutConfig.floors.filter((f) => f.level === activeFloor);

  const clearAll = async () => {
    const ok = await dialogs.confirm({
      title: 'Hủy tất cả xếp chỗ?', text: 'Thao tác sẽ đưa toàn bộ ghế hội trường về trạng thái trống để xếp lại từ đầu. Có thể hoàn tác ngay sau đó.',
      confirmLabel: 'Đồng ý hủy tất cả', cancelLabel: 'Không', tone: 'danger',
    });
    if (ok) await run('venue.clearSeats', { eventId: event.id }, { success: 'Đã giải phóng toàn bộ ghế ngồi' });
  };
  const releaseOrphans = async () => {
    const ok = await dialogs.confirm({
      title: 'Giải phóng ghế không còn trong sơ đồ?', text: `${orphans.length} đại biểu trở về chưa xếp chỗ. Thao tác này không hoàn tác được.`,
      confirmLabel: 'Giải phóng', cancelLabel: 'Hủy', tone: 'danger',
    });
    if (ok) await run('venue.releaseOrphans', { eventId: event.id }, { success: `Đã giải phóng ${orphans.length} ghế` });
  };
  /** "Chưa xếp" shortcut (m4b §3.4, BUG-09): the first free seat for the guest's group, with the guest already picked. */
  const seatGuest = (g: SeatGuestView) => {
    const code = suggestSeat(hall, new Set(occupantOf.keys()), g.group, g.isVip);
    if (!code) return toast.warning('Hội trường đã hết ghế trống phù hợp');
    setOpen({ kind: 'seat', code, preselect: g });
  };
  const unseat = (g: SeatGuestView) => {
    const code = seatOf.get(g.id);
    if (code) void run('venue.applySeats', { eventId: event.id, changes: [{ seatCode: code, from: g.id, to: null }] }, { success: `Đã hủy xếp chỗ ghế ${code}` });
  };

  const opened = open?.kind === 'seat' ? { code: open.code, zone: zoneOfSeat(hall, open.code)!, occupant: byId.get(occupantOf.get(open.code)!) ?? null } : null;

  const moreActions = [
    ...(canWrite ? [
      { id: 'hall', label: 'Đổi hội trường', icon: 'building' as const, onSelect: () => setOpen({ kind: 'hall' }) },
      { id: 'zones', label: 'Cấu hình phân khu & thiết bị', icon: 'layers' as const, onSelect: () => setOpen({ kind: 'zones' }) },
    ] : []),
    ...(canAdminHalls ? [{ id: 'catalog', label: 'Mở hội trường mẫu', icon: 'external-link' as const, href: '/admin/halls' }] : []),
    ...(canWrite ? [{ id: 'clear', label: 'Hủy tất cả xếp chỗ', icon: 'undo' as const, tone: 'danger' as const, disabled: seats.length === 0, onSelect: () => void clearAll() }] : []),
  ];

  const chart = (
    <SectionCard title={name} icon="armchair"
      subtitle={`${location || 'Chưa cập nhật địa điểm'} • Tổng ${formatCount(capacity)} ghế (${hall.zones.length} khu)`}
      actions={
        <>
          {canWrite && <Button variant="secondary" icon="layers" onClick={() => setOpen({ kind: 'zones' })}>Phân khu & bố trí</Button>}
          {moreActions.length > 0 && <MenuButton label="Thao tác khác" items={moreActions} />}
          <PrintLink href={`/events/${event.id}/seating/print`} label="In sơ đồ" />
          {canWrite && <Button icon="users" disabled={!interactive} onClick={() => setOpen({ kind: 'auto' })}>Tự động xếp chỗ</Button>}
        </>
      }>
      <div className="space-y-4">
        {orphans.length > 0 && (
          <Alert tone="warning" title={`${orphans.length} chỗ đã xếp không còn trong sơ đồ hội trường`}
            action={canWrite ? <Button variant="secondary" onClick={() => void releaseOrphans()}>Giải phóng các ghế này</Button> : undefined}>
            {orphans.map((s) => `${s.seatCode} (${guestName(s.guestId)})`).join(', ')}. Các đại biểu này vẫn tính là đã xếp chỗ cho tới khi được giải phóng hoặc xếp lại.
          </Alert>
        )}
        {canWrite && unpartitioned && (
          <Alert tone="info" title="Chưa phân chia khu vực đại biểu"
            action={<Button variant="secondary" icon="layers" onClick={() => setOpen({ kind: 'zones' })}>Phân khu & bố trí</Button>}>
            Hội trường mẫu chỉ có các khối ghế vật lý. Bấm "Phân khu & bố trí" để chỉ định nhóm đại biểu, khu VIP hoặc tùy chỉnh Backdrop, Màn LED, Màn phụ, Standee và số tầng cho sự kiện này.
          </Alert>
        )}
        <ProgressBar value={seatedInHall} max={capacity} label={`${formatCount(seatedInHall)}/${formatCount(capacity)} ghế đã xếp`} />
        <StageHeader fixtures={layoutConfig.fixtures} />

        {twoOrMoreFloors && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo tầng">
            <Button
              type="button"
              variant={activeFloor === 'all' ? 'primary' : 'secondary'}
              onClick={() => setFloorFilter('all')}
            >
              Tất cả ({layoutConfig.floors.length} tầng · {formatCount(capacity)} ghế)
            </Button>
            {layoutConfig.floors.map((fl) => {
              const floorSeats = hall.zones
                .filter((z) => (z.floor ?? 1) === fl.level)
                .reduce((sum, z) => sum + z.seatCount, 0);
              return (
                <Button
                  key={fl.level}
                  type="button"
                  variant={activeFloor === fl.level ? 'primary' : 'secondary'}
                  onClick={() => setFloorFilter(fl.level)}
                >
                  {fl.name} ({formatCount(floorSeats)})
                </Button>
              );
            })}
          </div>
        )}

        {visibleFloors.map((floor) => {
          const floorZones = hall.zones
            .map((zone, idx) => ({ zone, assigned: occupancy[idx]!.assigned }))
            .filter(({ zone }) => (zone.floor ?? 1) === floor.level);

          return (
            <div key={floor.level} className="space-y-3">
              {twoOrMoreFloors && (
                floor.level >= 2
                  ? <BalconyRail floor={floor} fixtures={layoutConfig.fixtures} />
                  : (
                    <div className="flex items-center gap-2">
                      <Badge tone="slate" icon="layers">{floor.name}</Badge>
                    </div>
                  )
              )}
              <WallFixtureStrip fixtures={layoutConfig.fixtures} floor={floor.level} />
              {floorZones.length === 0 ? (
                <p className="rounded-control border border-dashed border-line p-3 text-xs text-ink-muted">
                  Chưa có dãy ghế nào ở {floor.name}.
                </p>
              ) : (
                floorZones.map(({ zone, assigned }) => (
                  <ZoneBlock key={zone.key} zone={zone} assigned={assigned} occupantOf={occupantOf} byId={byId} interactive={interactive}
                    onSeat={(code) => setOpen({ kind: 'seat', code })} />
                ))
              )}
            </div>
          );
        })}

        <RearFoyerStrip fixtures={layoutConfig.fixtures} />
      </div>
    </SectionCard>
  );

  return (
    <div className="space-y-4">
      {notReady}
      {roster ? (
        // Two panes on wide screens: the chart, and the finder beside it so a guest is placed without scrolling away.
        <div className="space-y-4 xl:grid xl:grid-cols-3 xl:items-start xl:gap-4 xl:space-y-0">
          <div className="min-w-0 xl:col-span-2">{chart}</div>
          <div className="min-w-0 xl:sticky xl:top-16">
            <GuestFinder guests={roster} hall={hall} seatOf={seatOf} interactive={interactive} onSeat={seatGuest} onUnseat={unseat} />
          </div>
        </div>
      ) : chart}

      {opened && roster && (
        <SeatDialog event={event} zone={opened.zone} code={opened.code} occupant={opened.occupant} guests={roster} seatOf={seatOf}
          preselect={open?.kind === 'seat' ? open.preselect : undefined} onClose={close} />
      )}
      {open?.kind === 'hall' && <ChangeHallDialog event={event} hall={hall} templates={templates} seats={seats} onClose={close} />}
      {open?.kind === 'zones' && <ZonesDialog event={event} hall={hall} template={template} seats={seats} onClose={close} />}
      {open?.kind === 'auto' && roster && <AutoAssignDialog event={event} hall={hall} guests={roster} seats={seats} onClose={close} />}
    </div>
  );
}

function ZoneBlock({ zone, assigned, occupantOf, byId, interactive, onSeat }: {
  zone: HallZone; assigned: number; occupantOf: ReadonlyMap<SeatCode, GuestId>; byId: ReadonlyMap<GuestId, SeatGuestView>; interactive: boolean; onSeat: (code: SeatCode) => void;
}) {
  const layout = resizeSeatLayout(zone.seatLayout, zone.seatCount);
  const groupText = zone.assignedGroup === 'all' && !zone.vipZone
    ? 'Chưa phân nhóm đại biểu'
    : ZONE_GROUPS[zone.assignedGroup].short;

  return (
    <section aria-labelledby={`zone-${zone.key}`} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={`zone-${zone.key}`} className="sr-only">{zone.name}</h3>
        <ZoneBadge zone={zone} />
        {zone.vipZone && <Badge tone="amber" icon="star">Khu VIP</Badge>}
        <span className="text-xs text-ink-muted">{groupText}</span>
        <span className="ml-auto text-sm tabular-nums text-ink-2">{assigned}/{zone.seatCount} đã xếp</span>
      </div>
      <div className="overflow-x-auto pb-1">
        <ul className="grid gap-1" style={{ gridTemplateColumns: `repeat(${layout.columns}, minmax(${layout.columns > 12 ? '1.85rem' : '0'}, 1fr))` }}>
          {seatLayoutRows(zone).flatMap((row, rowIndex) => row.map((position, columnIndex) => {
            if (!position) return <li key={`empty-${rowIndex}-${columnIndex}`} aria-hidden="true" />;
            const code = seatCodes(zone)[position.seat - 1]!;
            const guestId = occupantOf.get(code);
            const guest = guestId ? byId.get(guestId) : undefined;
            const label = guestId
              ? `Ghế ${code}: ${guest ? `${guest.name}${guest.organization ? ` (${guest.organization})` : ''}` : 'đã xếp'}${interactive ? '. Bấm để thay đổi' : ''}`
              : `Ghế trống ${code}${interactive ? '. Bấm để xếp đại biểu' : ''}`;
            return (
              <li key={code} className="min-w-0">
                <button type="button" disabled={!interactive} aria-label={label} title={label} onClick={() => onSeat(code)}
                  className={cn(
                    'group flex aspect-square min-w-0 w-full flex-col items-center justify-center gap-0.5 overflow-hidden rounded-control border p-1 text-center text-xs leading-tight transition-colors disabled:cursor-default',
                    guestId ? 'border-control-border bg-surface enabled:hover:bg-surface-2' : 'border-dashed border-control-border bg-surface-2 enabled:hover:bg-surface-3',
                  )}>
                  <span className="flex w-full items-center justify-center gap-1 font-semibold tabular-nums text-ink">
                    {code.slice(zone.prefix.length)}
                    {guestId && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-success-ink" />}
                  </span>
                  {guestId && (
                    <span className="w-full truncate text-xs text-ink-muted">{guest?.name ?? 'Đã xếp'}</span>
                  )}
                </button>
              </li>
            );
          }))}
        </ul>
      </div>
    </section>
  );
}

type SeatFilter = 'unseated' | 'seated' | 'all';

/**
 * Find a guest by name, organization, title or seat; seat an unseated one in a single step. Every count here is
 * counted from the same candidates the list shows (attending first, then not answered; declined never).
 */
function GuestFinder({ guests, hall, seatOf, interactive, onSeat, onUnseat }: {
  guests: ReadonlyArray<SeatGuestView>; hall: EventHall; seatOf: ReadonlyMap<GuestId, SeatCode>; interactive: boolean;
  onSeat: (g: SeatGuestView) => void; onUnseat: (g: SeatGuestView) => void;
}) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<SeatFilter>('unseated');
  const candidates = seatCandidates(guests);
  const unseated = candidates.filter((g) => !seatOf.has(g.id));
  const unseatedAttending = unseated.filter((g) => isAttending(g.rsvpStatus)).length;
  const unseatedPending = unseated.length - unseatedAttending;
  const options: ReadonlyArray<{ value: SeatFilter; label: string }> = [
    { value: 'unseated', label: `Chưa xếp chỗ (${unseated.length})` },
    { value: 'seated', label: `Đã xếp chỗ (${candidates.length - unseated.length})` },
    { value: 'all', label: `Tất cả (${candidates.length})` },
  ];
  const rows = candidates.filter((g) => {
    const seated = seatOf.has(g.id);
    return (filter === 'all' || (filter === 'seated') === seated) && matchesQuery(q, g.name, g.organization, g.title, seatOf.get(g.id));
  });
  const subtitle = unseated.length === 0
    ? 'Mọi đại biểu tham dự hoặc chưa phản hồi đều đã có ghế'
    : `${unseated.length} đại biểu chưa có ghế: ${unseatedAttending} tham dự, ${unseatedPending} chưa phản hồi`;

  return (
    <SectionCard title="Tìm đại biểu" icon="search" subtitle={subtitle}>
      <div className="space-y-3">
        <FilterBar search={{ value: q, onChange: setQ, placeholder: 'Tên, cơ quan hoặc mã ghế...' }}
          filters={[{ id: 'seat', label: 'Xếp chỗ', value: filter, options, onChange: (v) => setFilter(v as SeatFilter) }]} />
        <DataTable<SeatGuestView>
          rows={rows}
          rowKey={(g) => g.id}
          stickyHeader
          maxHeight="calc(100dvh - 22rem)"
          empty={{ icon: 'users', title: q ? 'Không tìm thấy đại biểu phù hợp' : filter === 'unseated' ? 'Mọi đại biểu đã có ghế' : 'Không có đại biểu trong mục này' }}
          columns={[
            {
              id: 'name', header: 'Đại biểu', cell: (g) => (
                <span className="block min-w-0 space-y-1">
                  <span className="block font-semibold text-ink">{g.name}</span>
                  {(g.title || g.organization) && <span className="block text-xs text-ink-muted">{[g.title, g.organization].filter(Boolean).join(', ')}</span>}
                  <span className="flex flex-wrap gap-1">
                    {g.isVip && <Badge tone="amber" icon="star">VIP</Badge>}
                    <Badge tone={GUEST_GROUPS[g.group].tone}>{GUEST_GROUPS[g.group].short}</Badge>
                    {!isAttending(g.rsvpStatus) && <StatusBadge registry={RSVP} value={g.rsvpStatus} size="sm" />}
                  </span>
                </span>
              ),
            },
            {
              id: 'seat', header: 'Ghế', align: 'right', width: '8rem', cell: (g) => {
                const code = seatOf.get(g.id);
                if (!code) return interactive ? <Button variant="secondary" icon="armchair" onClick={() => onSeat(g)}>Xếp chỗ</Button> : <span className="text-xs text-ink-muted">Chưa xếp</span>;
                const zone = zoneOfSeat(hall, code);
                return (
                  <span className="inline-flex items-center gap-1">
                    <Badge tone={zone ? ZONE_COLORS[zone.color].tone : 'slate'}>{code}</Badge>
                    {interactive && <IconButton icon="x" tone="red" label={`Bỏ xếp chỗ của ${g.name}`} onClick={() => onUnseat(g)} />}
                  </span>
                );
              },
            },
          ]}
        />
      </div>
    </SectionCard>
  );
}
