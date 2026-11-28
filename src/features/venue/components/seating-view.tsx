'use client';

import { useMemo, useState } from 'react';
import {
  Alert, Badge, Button, DataTable, EmptyState, FilterBar, Icon, IconButton, MenuButton, PrintLink, ProgressBar, SectionCard, StatusBadge, Tabs, useDialogs, useToast,
} from '@/components/ui';
import type { GuestId, SeatCode } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { matchesQuery } from '@/core/text';
import { GUEST_GROUPS, isAttending, RSVP } from '@/core/vocab';
import type { EventHall, FixtureType, HallFixture, HallLayoutConfig, HallShape, HallShapeKind, HallTemplate } from '../contract';
import { computeCinemaLayout, fixtureCoords } from '../domain/cinema-geometry';
import {
  createHallShape, DEFAULT_SINGLE_FLOOR, DEFAULT_TWO_FLOORS, FIXTURE_TYPE_VALUES, FIXTURE_TYPES, formatCount, GROUP_TONES,
  hallCapacity, normalizeHallLayoutConfig, orphanSeats, seatCodes, seatGroupOf, SHAPE_KIND_VALUES, SHAPE_KINDS, suggestSeat,
  ZONE_COLORS, ZONE_GROUP_VALUES, ZONE_GROUPS, zoneOccupancy, zoneOfSeat, type ZoneGroup,
} from '../domain/halls';
import { HallCinemaMap, type CinemaMapMode } from './hall-cinema-map';
import { AutoAssignDialog, ChangeHallDialog, ZonesDialog } from './hall-dialogs';
import { HallShapeInspector } from './hall-shape-inspector';
import type { SeatGuestView, SeatingScreenData } from './screen-types';
import { SeatDialog, seatCandidates } from './seat-dialog';

type Open = { kind: 'seat'; code: SeatCode; preselect?: SeatGuestView } | { kind: 'hall' } | { kind: 'zones' } | { kind: 'auto' };

const inputCls =
  'h-8 w-full rounded-control border border-control-border bg-surface px-2 text-xs text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none';

function makeFixtureId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `fx-${crypto.randomUUID().slice(0, 8)}`
    : `fx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

const DEFAULT_ADD_FIXTURE: Readonly<Record<FixtureType, Pick<HallFixture, 'label' | 'position' | 'x' | 'y' | 'rotation' | 'width'>>> = {
  backdrop: { label: 'Backdrop sân khấu', position: 'stage_center', x: 500, y: 46, rotation: 0, width: 240 },
  led: { label: 'Màn LED chính', position: 'stage_center', x: 500, y: 46, rotation: 0, width: 280 },
  side_screen: { label: 'Màn phụ hội trường', position: 'stage_left', x: 150, y: 92, rotation: -25, width: 112 },
  speaker: { label: 'Loa hội trường', position: 'stage_left', x: 196, y: 84, rotation: -15, width: 52 },
  standee: { label: 'Standee chào mừng', position: 'wall_left', x: 96, y: 300, rotation: 0, width: 48 },
  podium: { label: 'Bục phát biểu', position: 'stage_right', x: 740, y: 92, rotation: 0, width: 56 },
  other: { label: 'Thiết bị khác', position: 'hall_back', x: 500, y: 660, rotation: 0, width: 84 },
};

/** The hall's display name: the template it was copied from, or a plain label when that template is gone (m4b BUG-11, BUG-12). */
export function hallTitle(hall: EventHall, templates: ReadonlyArray<HallTemplate>): { name: string; location: string; template: HallTemplate | null } {
  const template = templates.find((t) => t.id === hall.templateId) ?? null;
  return template
    ? { name: template.name, location: template.location, template }
    : { name: 'Hội trường riêng của sự kiện (mẫu gốc không còn trong danh mục)', location: '', template: null };
}

/** "Sơ đồ chỗ ngồi" (Cinema Seat Map): 1-screen auditorium view with 3 direct interactive modes. */
export function SeatingView({ data }: { data: SeatingScreenData }) {
  const { event, hall, templates, seats, guests, canWrite, canAdminHalls } = data;
  const run = useCommand();
  const dialogs = useDialogs();
  const toast = useToast();
  const [open, setOpen] = useState<Open | null>(null);
  const [mode, setMode] = useState<CinemaMapMode>('seat');
  const [floorFilter, setFloorFilter] = useState<'all' | number>('all');
  const [pickedGuest, setPickedGuest] = useState<SeatGuestView | null>(null);
  const [activeBrush, setActiveBrush] = useState<ZoneGroup>('VIP');
  const [draftLayout, setDraftLayout] = useState<HallLayoutConfig | null>(null);
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);

  const roster = guests.ready ? guests.value : null;
  const byId = useMemo(() => new Map((roster ?? []).map((g) => [g.id, g])), [roster]);
  const occupantOf = useMemo(() => new Map(seats.map((s) => [s.seatCode, s.guestId])), [seats]);
  const seatOf = useMemo(() => new Map(seats.map((s) => [s.guestId, s.seatCode])), [seats]);
  const interactive = canWrite && roster !== null;
  const close = () => setOpen(null);

  const savedLayout = useMemo(
    () => (hall ? normalizeHallLayoutConfig(hall.layoutConfig, hall.zones) : normalizeHallLayoutConfig(undefined)),
    [hall],
  );
  const currentLayout = draftLayout ?? savedLayout;
  const effectiveHall = useMemo(
    () => (hall ? ({ ...hall, layoutConfig: currentLayout }) : null),
    [hall, currentLayout],
  );
  const cinema = useMemo(
    () => (effectiveHall ? computeCinemaLayout(effectiveHall) : null),
    [effectiveHall],
  );
  const paintSummary = useMemo(() => {
    if (!effectiveHall) return [];
    const counts = new Map<ZoneGroup, number>();
    for (const g of ZONE_GROUP_VALUES) counts.set(g, 0);
    for (const z of effectiveHall.zones) {
      for (const code of seatCodes(z)) {
        const grp = seatGroupOf(effectiveHall, code);
        counts.set(grp, (counts.get(grp) ?? 0) + 1);
      }
    }
    return ZONE_GROUP_VALUES.map((group) => ({ group, count: counts.get(group) ?? 0 })).filter((x) => x.count > 0);
  }, [effectiveHall]);

  const notReady = !guests.ready && (
    <Alert tone="warning" title="Danh sách khách mời chưa sẵn sàng">
      Sơ đồ hiển thị các ghế đã xếp nhưng chưa có tên đại biểu. Xếp chỗ, tự động xếp và tìm đại biểu mở khi phân hệ Khách mời hoạt động.
    </Alert>
  );

  if (!hall || !effectiveHall || !cinema) {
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

  const isDirty = draftLayout !== null;

  const hasSeatPaint = Object.keys(currentLayout.seatGroups ?? {}).length > 0;
  const unpartitioned = !hasSeatPaint && hall.zones.every((z) => z.assignedGroup === 'all' && !z.vipZone);
  const twoOrMoreFloors = currentLayout.floors.length > 1;
  const activeFloor = floorFilter === 'all' || !currentLayout.floors.some((f) => f.level === floorFilter) ? 'all' : floorFilter;

  const selectedFixture = selectedFixtureId
    ? currentLayout.fixtures.find((f) => f.id === selectedFixtureId) ?? null
    : null;
  const currentShapes = currentLayout.shapes ?? [];
  const selectedShape = selectedShapeId
    ? currentShapes.find((s) => s.id === selectedShapeId) ?? null
    : null;

  const saveLayout = async (successMessage = 'Đã lưu bố trí hội trường riêng cho sự kiện này!') => {
    if (!draftLayout) return;
    const normalized = normalizeHallLayoutConfig(draftLayout, hall.zones);
    const done = await run(
      'venue.updateEventZones',
      { eventId: event.id, version: hall.version, zones: hall.zones, layoutConfig: normalized, releaseOrphans: false },
      { success: successMessage },
    );
    if (done) setDraftLayout(null);
  };

  const resetToTemplate = async () => {
    if (!template) return;
    const ok = await dialogs.confirm({
      title: 'Khôi phục bố trí theo Hội trường mẫu?',
      text: `Sơ đồ sự kiện sẽ quay về cấu trúc vật lý mặc định của "${template.name}" (xóa phân khu đại biểu, thiết bị và khối nền riêng của sự kiện). Ghế đã xếp vẫn được giữ nếu khớp vị trí.`,
      confirmLabel: 'Khôi phục theo mẫu',
      cancelLabel: 'Hủy',
      tone: 'warning',
    });
    if (!ok) return;
    const done = await run(
      'venue.setEventHall',
      { eventId: event.id, version: hall.version, templateId: template.id, seats: 'remap' },
      { success: `Đã khôi phục theo hội trường mẫu "${template.name}"` },
    );
    if (done) {
      setDraftLayout(null);
      setSelectedFixtureId(null);
      setSelectedShapeId(null);
    }
  };

  const paintSeats = (codes: ReadonlyArray<SeatCode>, group: ZoneGroup) => {
    const nextSeatGroups: Record<string, ZoneGroup> = { ...(currentLayout.seatGroups ?? {}) };
    for (const code of codes) {
      if (group === 'all') delete nextSeatGroups[code];
      else nextSeatGroups[code] = group;
    }
    setDraftLayout({ ...currentLayout, seatGroups: nextSeatGroups });
  };

  const clearAllPaint = () => {
    setDraftLayout({ ...currentLayout, seatGroups: {} });
  };

  const addFixture = (type: FixtureType) => {
    const preset = DEFAULT_ADD_FIXTURE[type];
    const next: HallFixture = {
      id: makeFixtureId(),
      type,
      label: preset.label,
      position: preset.position,
      floor: activeFloor === 'all' ? 1 : activeFloor,
      note: '',
      x: Math.min(cinema.width - 32, preset.x ?? Math.round(cinema.width * 0.5)),
      y: Math.min(cinema.height - 28, preset.y ?? 90),
      rotation: preset.rotation,
      width: preset.width,
    };
    setDraftLayout({ ...currentLayout, fixtures: [...currentLayout.fixtures, next] });
    setSelectedShapeId(null);
    setSelectedFixtureId(next.id);
  };

  const duplicateFixture = (id: string) => {
    const src = currentLayout.fixtures.find((f) => f.id === id);
    if (!src) return;
    const fc = fixtureCoords(src, cinema);
    const copy: HallFixture = {
      ...src,
      id: makeFixtureId(),
      label: `${src.label} (bản sao)`,
      x: Math.min(cinema.width - 32, Math.round(fc.x + 28)),
      y: Math.min(cinema.height - 28, Math.round(fc.y + 24)),
    };
    setDraftLayout({ ...currentLayout, fixtures: [...currentLayout.fixtures, copy] });
    setSelectedShapeId(null);
    setSelectedFixtureId(copy.id);
  };

  const updateFixture = (id: string, patch: Partial<HallFixture>) => {
    setDraftLayout({
      ...currentLayout,
      fixtures: currentLayout.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    });
  };

  const removeFixture = (id: string) => {
    setDraftLayout({
      ...currentLayout,
      fixtures: currentLayout.fixtures.filter((f) => f.id !== id),
    });
    if (selectedFixtureId === id) setSelectedFixtureId(null);
  };

  const addShape = (kind: HallShapeKind) => {
    const next = createHallShape(kind, activeFloor === 'all' ? 1 : activeFloor, cinema.height);
    setDraftLayout({ ...currentLayout, shapes: [...currentShapes, next] });
    setSelectedFixtureId(null);
    setSelectedShapeId(next.id);
  };

  const updateShape = (id: string, patch: Partial<HallShape>) => {
    setDraftLayout({
      ...currentLayout,
      shapes: currentShapes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const duplicateShape = (id: string) => {
    const src = currentShapes.find((s) => s.id === id);
    if (!src) return;
    const copy: HallShape = {
      ...src,
      id: `sh-${makeFixtureId().slice(3)}`,
      x: Math.min(cinema.width - 32, Math.round(src.x + 28)),
      y: Math.min(cinema.height - 28, Math.round(src.y + 24)),
    };
    setDraftLayout({ ...currentLayout, shapes: [...currentShapes, copy] });
    setSelectedShapeId(copy.id);
  };

  const removeShape = (id: string) => {
    setDraftLayout({
      ...currentLayout,
      shapes: currentShapes.filter((s) => s.id !== id),
    });
    if (selectedShapeId === id) setSelectedShapeId(null);
  };

  const toggleFloorCount = (nextTwoFloors: boolean) => {
    const nextFloors = nextTwoFloors
      ? [currentLayout.floors[0] ?? DEFAULT_TWO_FLOORS[0]!, currentLayout.floors[1] ?? DEFAULT_TWO_FLOORS[1]!]
      : [currentLayout.floors[0] ?? DEFAULT_SINGLE_FLOOR[0]!];
    const nextFixtures = currentLayout.fixtures.map((f) => ({
      ...f,
      floor: nextTwoFloors ? f.floor : 1,
    }));
    const nextShapes = currentShapes.map((s) => ({
      ...s,
      floor: nextTwoFloors ? s.floor : 1,
    }));
    setDraftLayout({ ...currentLayout, floors: nextFloors, fixtures: nextFixtures, shapes: nextShapes });
    if (!nextTwoFloors && activeFloor === 2) setFloorFilter('all');
  };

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

  const handleSeatClick = async (code: SeatCode) => {
    if (pickedGuest) {
      const currentOccupant = occupantOf.get(code) ?? null;
      if (currentOccupant) {
        setOpen({ kind: 'seat', code, preselect: pickedGuest });
        return;
      }
      const prevCode = seatOf.get(pickedGuest.id);
      const changes = [
        ...(prevCode ? [{ seatCode: prevCode, from: pickedGuest.id, to: null }] : []),
        { seatCode: code, from: null, to: pickedGuest.id },
      ];
      const done = await run('venue.applySeats', { eventId: event.id, changes }, { success: `Đã xếp ${pickedGuest.name} vào ghế ${code}` });
      if (done) setPickedGuest(null);
      return;
    }
    setOpen({ kind: 'seat', code });
  };

  /** "Chưa xếp" shortcut (m4b §3.4, BUG-09): the first free seat for the guest's group, with the guest already picked. */
  const seatGuest = (g: SeatGuestView) => {
    const code = suggestSeat(effectiveHall, new Set(occupantOf.keys()), g.group, g.isVip);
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
      { id: 'zones', label: 'Cấu hình chi tiết phân khu (bảng)', icon: 'layers' as const, onSelect: () => setOpen({ kind: 'zones' }) },
      ...(template ? [{ id: 'reset-template', label: 'Khôi phục theo Hội trường mẫu', icon: 'refresh' as const, onSelect: () => void resetToTemplate() }] : []),
    ] : []),
    ...(canAdminHalls ? [{ id: 'catalog', label: 'Mở hội trường mẫu', icon: 'external-link' as const, href: '/admin/halls' }] : []),
    ...(canWrite ? [{ id: 'clear', label: 'Hủy tất cả xếp chỗ', icon: 'undo' as const, tone: 'danger' as const, disabled: seats.length === 0, onSelect: () => void clearAll() }] : []),
  ];

  const chart = (
    <SectionCard title={name} icon="armchair"
      subtitle={`${location || 'Chưa cập nhật địa điểm'} • Tổng ${formatCount(capacity)} ghế (${hall.zones.length} khu)`}
      actions={
        <>
          {canWrite && (
            <Tabs
              variant="segmented"
              value={mode}
              onChange={(v) => {
                setMode(v as CinemaMapMode);
                setPickedGuest(null);
              }}
              items={[
                { id: 'seat', label: 'Xếp đại biểu' },
                { id: 'paint', label: 'Tô phân khu' },
                { id: 'fixtures', label: 'Thiết bị & Vẽ nền' },
              ]}
            />
          )}
          {moreActions.length > 0 && <MenuButton label="Thao tác khác" items={moreActions} />}
          <PrintLink href={`/events/${event.id}/seating/print`} label="In sơ đồ" />
          {canWrite && <Button icon="users" disabled={!interactive} onClick={() => setOpen({ kind: 'auto' })}>Tự động xếp chỗ</Button>}
        </>
      }>
      <div className="space-y-2.5">
        {orphans.length > 0 && (
          <Alert tone="warning" title={`${orphans.length} chỗ đã xếp không còn trong sơ đồ hội trường`}
            action={canWrite ? <Button variant="secondary" onClick={() => void releaseOrphans()}>Giải phóng các ghế này</Button> : undefined}>
            {orphans.map((s) => `${s.seatCode} (${guestName(s.guestId)})`).join(', ')}. Các đại biểu này vẫn tính là đã xếp chỗ cho tới khi được giải phóng hoặc xếp lại.
          </Alert>
        )}

        {/* Unsaved per-event layout banner */}
        {isDirty && canWrite && (
          <Alert
            tone="info"
            title="Đang có thay đổi bố trí riêng cho sự kiện này"
            action={(
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" variant="secondary" onClick={() => { setDraftLayout(null); setSelectedFixtureId(null); setSelectedShapeId(null); }}>
                  Hủy
                </Button>
                <Button type="button" icon="check" onClick={() => void saveLayout()}>
                  Lưu sơ đồ sự kiện
                </Button>
              </div>
            )}
          >
            Mọi chỉnh sửa phân khu, thiết bị và khối nền chỉ lưu riêng cho sự kiện này, không làm thay đổi Hội trường mẫu.
          </Alert>
        )}

        {/* Floor Filter Pills when hall has >= 2 floors */}
        {twoOrMoreFloors && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo tầng">
            <Button
              type="button"
              variant={activeFloor === 'all' ? 'primary' : 'secondary'}
              onClick={() => setFloorFilter('all')}
            >
              Toàn cảnh ({currentLayout.floors.length} tầng · {formatCount(capacity)} ghế)
            </Button>
            {currentLayout.floors.map((fl) => {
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

        {/* Mode-specific top strip */}
        {mode === 'seat' && (
          <>
            <ProgressBar value={seatedInHall} max={capacity} label={`${formatCount(seatedInHall)}/${formatCount(capacity)} ghế đã xếp`} />
            {pickedGuest && (
              <Alert tone="info" action={<Button variant="ghost" onClick={() => setPickedGuest(null)}>Bỏ chọn</Button>}>
                Đang chọn <strong>{pickedGuest.name}</strong> — bấm thẳng vào ghế trống trên sơ đồ để xếp chỗ nhanh.
              </Alert>
            )}
            {canWrite && unpartitioned && !pickedGuest && (
              <Alert tone="info" title="Chưa phân chia khu vực đại biểu"
                action={<Button variant="secondary" icon="layers" onClick={() => setMode('paint')}>Tô phân khu trực tiếp</Button>}>
                Hội trường mẫu chỉ có các khối ghế vật lý. Chuyển sang &ldquo;Tô phân khu&rdquo; để bấm chọn hàng/khối hoặc khoanh vùng tô màu cho từng nhóm đại biểu ngay trên sơ đồ.
              </Alert>
            )}
          </>
        )}

        {mode === 'paint' && canWrite && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-control border border-line bg-surface-2 p-2">
            <span className="text-xs font-semibold text-ink-2 mr-1">Chọn nhóm để tô:</span>
            {ZONE_GROUP_VALUES.map((group) => {
              const selected = activeBrush === group;
              return (
                <button
                  key={group}
                  type="button"
                  data-tone={GROUP_TONES[group]}
                  aria-pressed={selected}
                  onClick={() => setActiveBrush(group)}
                  style={{
                    background: selected ? 'var(--tone-solid)' : 'var(--surface)',
                    color: selected ? 'var(--tone-on-solid)' : 'var(--ink-2)',
                    borderColor: selected ? 'var(--tone-solid)' : 'var(--control-border)',
                  }}
                  className="inline-flex items-center gap-1.5 rounded-control border px-2.5 py-1 text-xs font-medium transition-colors"
                >
                  <span aria-hidden="true" className="size-2 rounded-full" style={{ background: selected ? 'var(--tone-on-solid)' : 'var(--tone-solid)' }} />
                  {group === 'all' ? 'Xóa phân khu' : ZONE_GROUPS[group].short}
                </button>
              );
            })}
          </div>
        )}

        <HallCinemaMap
          hall={effectiveHall}
          mode={mode}
          activeFloor={activeFloor}
          interactive={interactive}
          occupantOf={occupantOf}
          byId={byId}
          activeBrush={activeBrush}
          selectedFixtureId={selectedFixtureId}
          selectedShapeId={selectedShapeId}
          onSeatClick={(code) => void handleSeatClick(code)}
          onPaintSeats={paintSeats}
          onClearPaint={clearAllPaint}
          onSelectFixture={(id) => {
            setSelectedFixtureId(id);
            if (id) setSelectedShapeId(null);
          }}
          onMoveFixture={(id, x, y) => updateFixture(id, { x, y })}
          onSelectShape={(id) => {
            setSelectedShapeId(id);
            if (id) setSelectedFixtureId(null);
          }}
          onMoveShape={(id, x, y) => updateShape(id, { x, y })}
          onResizeShape={(id, width, height) => updateShape(id, { width, height })}
        />
      </div>
    </SectionCard>
  );

  const brushLabel = activeBrush === 'all' ? 'Chưa phân khu' : ZONE_GROUPS[activeBrush].short;

  const sidebar = mode === 'paint' ? (
    <SectionCard
      title="Tổng quan phân khu"
      icon="layers"
      subtitle="Phân khu đại biểu chỉ lưu riêng cho sự kiện này, không làm thay đổi Hội trường mẫu."
    >
      <div className="space-y-3">
        <ul className="space-y-1.5 text-sm">
          {paintSummary.map(({ group, count }) => (
            <li key={group} data-tone={GROUP_TONES[group]} className="flex items-center justify-between gap-2 rounded-control border border-line bg-surface-2 px-2.5 py-1.5">
              <span className="inline-flex items-center gap-2 text-ink">
                <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: 'var(--tone-solid)' }} />
                {group === 'all' ? 'Chưa phân khu' : ZONE_GROUPS[group].short}
              </span>
              <span className="font-semibold tabular-nums text-ink-2">{formatCount(count)} ghế</span>
            </li>
          ))}
        </ul>

        <div className="space-y-1.5 border-t border-line pt-3">
          <p className="text-xs font-semibold text-ink">Gán nhanh theo khu / tầng ({brushLabel})</p>
          {twoOrMoreFloors && (
            <div className="flex flex-wrap gap-1.5">
              {currentLayout.floors.map((fl) => {
                const floorCodes = hall.zones.filter((z) => (z.floor ?? 1) === fl.level).flatMap((z) => seatCodes(z));
                return (
                  <Button key={fl.level} type="button" variant="secondary" onClick={() => paintSeats(floorCodes, activeBrush)}>
                    Cả Tầng {fl.level}
                  </Button>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap gap-1">
            {hall.zones.map((z) => (
              <Button key={z.key} type="button" variant="secondary" onClick={() => paintSeats(seatCodes(z), activeBrush)}>
                {z.name}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-line pt-3">
          {isDirty && (
            <Button icon="check" onClick={() => void saveLayout('Đã lưu phân khu đại biểu riêng cho sự kiện!')}>Lưu sơ đồ sự kiện</Button>
          )}
          <Button variant="secondary" onClick={() => setMode('seat')}>Chuyển sang Xếp đại biểu</Button>
        </div>
      </div>
    </SectionCard>
  ) : mode === 'fixtures' ? (
    <SectionCard
      title="Thiết bị & Vẽ nền sự kiện"
      icon="layout-template"
      subtitle="Thiết bị và khối nền vẽ thêm chỉ lưu riêng cho sự kiện này, không làm thay đổi Hội trường mẫu."
    >
      <div className="space-y-4">
        <div className="space-y-2.5 border-b border-line pb-3">
          <div className="space-y-1">
            <span className="block text-xs font-medium text-ink-2">Thêm thiết bị:</span>
            <div className="flex flex-wrap gap-1.5">
              {FIXTURE_TYPE_VALUES.map((type) => (
                <Button key={type} type="button" variant="secondary" icon={FIXTURE_TYPES[type].icon} onClick={() => addFixture(type)}>
                  {FIXTURE_TYPES[type].short}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-xs font-medium text-ink-2">Vẽ khối nền (Background):</span>
            <div className="flex flex-wrap gap-1.5">
              {SHAPE_KIND_VALUES.map((kind) => (
                <Button key={kind} type="button" variant="secondary" icon={SHAPE_KINDS[kind].icon} onClick={() => addShape(kind)}>
                  {SHAPE_KINDS[kind].short}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-xs font-medium text-ink-2">Cấu trúc tầng:</span>
            <div className="flex gap-1">
              <Button type="button" variant={!twoOrMoreFloors ? 'primary' : 'secondary'} onClick={() => toggleFloorCount(false)}>1 tầng</Button>
              <Button type="button" variant={twoOrMoreFloors ? 'primary' : 'secondary'} onClick={() => toggleFloorCount(true)}>2 tầng</Button>
            </div>
          </div>
        </div>

        {selectedFixture ? (() => {
          const fc = fixtureCoords(selectedFixture, cinema);
          const rot = selectedFixture.rotation ?? fc.rotation;
          const wid = selectedFixture.width ?? fc.width;
          const px = Math.round(selectedFixture.x ?? fc.x);
          const py = Math.round(selectedFixture.y ?? fc.y);
          return (
            <div className="space-y-2.5 rounded-control border border-line bg-surface-2 p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <Badge tone={FIXTURE_TYPES[selectedFixture.type].tone} icon={FIXTURE_TYPES[selectedFixture.type].icon}>
                  {FIXTURE_TYPES[selectedFixture.type].label}
                </Badge>
                <div className="flex items-center gap-1">
                  <IconButton icon="copy" label="Nhân bản thiết bị" onClick={() => duplicateFixture(selectedFixture.id)} />
                  <IconButton icon="trash" tone="red" label="Xóa thiết bị" onClick={() => removeFixture(selectedFixture.id)} />
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="fx-label" className="block font-medium text-ink-2">Tên thiết bị</label>
                <input id="fx-label" type="text" className={inputCls} value={selectedFixture.label}
                  onChange={(e) => updateFixture(selectedFixture.id, { label: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label htmlFor="fx-type" className="block font-medium text-ink-2">Loại</label>
                  <select id="fx-type" className={inputCls} value={selectedFixture.type}
                    onChange={(e) => updateFixture(selectedFixture.id, { type: e.target.value as FixtureType })}>
                    {FIXTURE_TYPE_VALUES.map((t) => <option key={t} value={t}>{FIXTURE_TYPES[t].label}</option>)}
                  </select>
                </div>
                {twoOrMoreFloors && (
                  <div className="space-y-1">
                    <label htmlFor="fx-floor" className="block font-medium text-ink-2">Tầng</label>
                    <select id="fx-floor" className={inputCls} value={selectedFixture.floor}
                      onChange={(e) => updateFixture(selectedFixture.id, { floor: Number(e.target.value) })}>
                      {currentLayout.floors.map((fl) => <option key={fl.level} value={fl.level}>Tầng {fl.level}</option>)}
                    </select>
                  </div>
                )}
              </div>
              <div className="space-y-1">
                <span className="block font-medium text-ink-2">Góc xoay ({rot}°)</span>
                <div className="flex flex-wrap gap-1">
                  {([-90, -45, 0, 45, 90] as const).map((deg) => (
                    <Button key={deg} type="button" variant={rot === deg ? 'primary' : 'secondary'} onClick={() => updateFixture(selectedFixture.id, { rotation: deg })}>
                      {deg > 0 ? `+${deg}°` : `${deg}°`}
                    </Button>
                  ))}
                </div>
                <input type="range" min={-180} max={180} value={rot} className="w-full"
                  aria-label="Góc xoay chi tiết"
                  onChange={(e) => updateFixture(selectedFixture.id, { rotation: Number(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <span className="block font-medium text-ink-2">Độ rộng ({wid})</span>
                <input type="range" min={32} max={480} value={wid} className="w-full"
                  aria-label="Độ rộng thiết bị"
                  onChange={(e) => updateFixture(selectedFixture.id, { width: Number(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <span className="block font-medium text-ink-2">Di chuyển tinh chỉnh</span>
                <div className="flex flex-wrap items-center gap-1">
                  <Button type="button" variant="secondary" onClick={() => updateFixture(selectedFixture.id, { x: Math.max(24, px - 12) })}>
                    <span className="sr-only">Dịch thiết bị sang trái</span><span aria-hidden="true">←</span>
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => updateFixture(selectedFixture.id, { y: Math.max(20, py - 12) })}>
                    <span className="sr-only">Dịch thiết bị lên trên</span><span aria-hidden="true">↑</span>
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => updateFixture(selectedFixture.id, { y: Math.min(cinema.height - 20, py + 12) })}>
                    <span className="sr-only">Dịch thiết bị xuống dưới</span><span aria-hidden="true">↓</span>
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => updateFixture(selectedFixture.id, { x: Math.min(cinema.width - 24, px + 12) })}>
                    <span className="sr-only">Dịch thiết bị sang phải</span><span aria-hidden="true">→</span>
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="flex items-center gap-1 text-ink-muted">
                    <span>X</span>
                    <input
                      type="number"
                      aria-label="Tọa độ X thiết bị"
                      className={inputCls}
                      value={px}
                      onChange={(e) => updateFixture(selectedFixture.id, { x: Math.max(24, Math.min(cinema.width - 24, Math.trunc(Number(e.target.value) || 0))) })}
                    />
                  </label>
                  <label className="flex items-center gap-1 text-ink-muted">
                    <span>Y</span>
                    <input
                      type="number"
                      aria-label="Tọa độ Y thiết bị"
                      className={inputCls}
                      value={py}
                      onChange={(e) => updateFixture(selectedFixture.id, { y: Math.max(20, Math.min(cinema.height - 20, Math.trunc(Number(e.target.value) || 0))) })}
                    />
                  </label>
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="fx-note" className="block font-medium text-ink-2">Ghi chú</label>
                <input
                  id="fx-note"
                  type="text"
                  className={inputCls}
                  placeholder="Ghi chú thiết bị..."
                  value={selectedFixture.note ?? ''}
                  onChange={(e) => updateFixture(selectedFixture.id, { note: e.target.value })}
                />
              </div>
            </div>
          );
        })() : selectedShape ? (
          <HallShapeInspector
            shape={selectedShape}
            floors={currentLayout.floors}
            cinemaWidth={cinema.width}
            cinemaHeight={cinema.height}
            onUpdate={(patch) => updateShape(selectedShape.id, patch)}
            onDuplicate={() => duplicateShape(selectedShape.id)}
            onRemove={() => removeShape(selectedShape.id)}
          />
        ) : (
          <p className="rounded-control border border-dashed border-line p-3 text-xs text-ink-muted">
            Bấm vào thiết bị hoặc khối nền (hình chữ nhật, hình tròn, text box) trên sơ đồ để đổi tên, xoay góc, đổi kích thước hoặc kéo thả vị trí mới.
          </p>
        )}

        {currentShapes.length > 0 && (
          <div className="space-y-1">
            <span className="block text-2xs font-semibold uppercase tracking-wide text-ink-muted">Khối nền ({currentShapes.length})</span>
            <ul className="space-y-1 text-xs">
              {currentShapes.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => { setSelectedShapeId(s.id); setSelectedFixtureId(null); }}
                    className="flex w-full items-center justify-between gap-2 rounded-control border border-line bg-surface px-2 py-1.5 text-left hover:bg-surface-2"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-ink">
                      <Icon name={SHAPE_KINDS[s.kind].icon} size={13} />
                      <span className="truncate">{s.text || SHAPE_KINDS[s.kind].label}</span>
                    </span>
                    {twoOrMoreFloors && <span className="shrink-0 text-ink-muted">T{s.floor}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {currentLayout.fixtures.length > 0 && (
          <div className="space-y-1">
            <span className="block text-2xs font-semibold uppercase tracking-wide text-ink-muted">Thiết bị ({currentLayout.fixtures.length})</span>
            <ul className="space-y-1 text-xs">
              {currentLayout.fixtures.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => { setSelectedFixtureId(f.id); setSelectedShapeId(null); }}
                    className="flex w-full items-center justify-between gap-2 rounded-control border border-line bg-surface px-2 py-1.5 text-left hover:bg-surface-2"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-ink">
                      <Icon name={FIXTURE_TYPES[f.type].icon} size={13} />
                      <span className="truncate">{f.label}</span>
                    </span>
                    {twoOrMoreFloors && <span className="shrink-0 text-ink-muted">T{f.floor}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {isDirty && (
          <div className="flex flex-col">
            <Button icon="check" onClick={() => void saveLayout('Đã lưu bố trí thiết bị & nền cho sự kiện!')}>Lưu sơ đồ sự kiện</Button>
          </div>
        )}
      </div>
    </SectionCard>
  ) : roster ? (
    <GuestFinder
      guests={roster}
      hall={effectiveHall}
      seatOf={seatOf}
      interactive={interactive}
      pickedGuestId={pickedGuest?.id ?? null}
      onPick={(g) => setPickedGuest((prev) => (prev?.id === g.id ? null : g))}
      onSeat={seatGuest}
      onUnseat={unseat}
    />
  ) : null;

  return (
    <div className="space-y-4">
      {notReady}
      {sidebar ? (
        <div className="space-y-4 xl:grid xl:grid-cols-12 xl:items-start xl:gap-4 xl:space-y-0">
          <div className="min-w-0 xl:col-span-9">{chart}</div>
          <div className="min-w-0 xl:col-span-3 xl:sticky xl:top-16">{sidebar}</div>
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

type SeatFilter = 'unseated' | 'seated' | 'all';

/**
 * Find a guest by name, organization, title or seat; seat an unseated one in a single step. Every count here is
 * counted from the same candidates the list shows (attending first, then not answered; declined never).
 */
function GuestFinder({ guests, hall, seatOf, interactive, pickedGuestId, onPick, onSeat, onUnseat }: {
  guests: ReadonlyArray<SeatGuestView>; hall: EventHall; seatOf: ReadonlyMap<GuestId, SeatCode>; interactive: boolean;
  pickedGuestId: GuestId | null; onPick: (g: SeatGuestView) => void;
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
                if (!code) {
                  if (!interactive) return <span className="text-xs text-ink-muted">Chưa xếp</span>;
                  return (
                    <span className="inline-flex items-center gap-1">
                      <Button variant={pickedGuestId === g.id ? 'primary' : 'secondary'} icon="armchair" onClick={() => onSeat(g)}>Xếp chỗ</Button>
                      <IconButton icon="map-pin" label={`Chọn ghế trên sơ đồ cho ${g.name}`} onClick={() => onPick(g)} />
                    </span>
                  );
                }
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
