'use client';

import { useMemo, useRef, useState } from 'react';
import { Button, Icon } from '@/components/ui';
import type { GuestId, SeatCode } from '@/core/brand';
import { cn } from '@/components/ui';
import type { EventHall, HallFixture, HallZone } from '../contract';
import { computeCinemaLayout, fixtureCoords, type CinemaLayout, type ComputedSeat } from '../domain/cinema-geometry';
import {
  FIXTURE_POSITIONS, FIXTURE_TYPE_VALUES, FIXTURE_TYPES, GROUP_TONES, normalizeHallLayoutConfig,
  seatGroupOf, ZONE_COLORS, ZONE_GROUPS, type ZoneGroup,
} from '../domain/halls';
import type { SeatGuestView } from './screen-types';

export type CinemaMapMode = 'seat' | 'paint' | 'fixtures' | 'design';

interface DragRect {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

interface FixtureDragState {
  id: string;
  offsetX: number;
  offsetY: number;
}

interface SeatDragState {
  startX: number;
  startY: number;
  moved: boolean;
  origins: ReadonlyArray<{ code: SeatCode; x: number; y: number; w: number; h: number }>;
}

const LEGEND_GROUPS: ReadonlyArray<ZoneGroup> = ['VIP', 'DaiBieuTW', 'DaiBieuHaNoi', 'QuocTe', 'DoanhNghiep', 'BaoChi'];

function seatTone(hall: Pick<EventHall, 'zones' | 'layoutConfig'>, zone: HallZone | undefined, code: SeatCode): string | null {
  const painted = hall.layoutConfig?.seatGroups?.[code];
  if (painted && painted !== 'all') return GROUP_TONES[painted];
  if (!zone) return null;
  if (zone.vipZone) return 'red';
  if (zone.assignedGroup !== 'all') return GROUP_TONES[zone.assignedGroup];
  if (zone.color !== 'slate') return ZONE_COLORS[zone.color].tone;
  return null;
}

export function HallCinemaMap({
  hall,
  mode = 'seat',
  activeFloor = 'all',
  interactive = true,
  occupantOf,
  byId,
  activeBrush = 'VIP',
  selectedFixtureId = null,
  designTool = 'select',
  selectedSeatCodes,
  onSeatClick,
  onPaintSeats,
  onSelectFixture,
  onMoveFixture,
  onClearPaint,
  onSelectSeats,
  onMoveSeats,
  onPlaceSeatAt,
}: {
  hall: Pick<EventHall, 'zones' | 'layoutConfig'>;
  mode?: CinemaMapMode;
  activeFloor?: 'all' | number;
  interactive?: boolean;
  occupantOf?: ReadonlyMap<SeatCode, GuestId>;
  byId?: ReadonlyMap<GuestId, SeatGuestView>;
  activeBrush?: ZoneGroup;
  selectedFixtureId?: string | null;
  designTool?: 'select' | 'add_seat';
  selectedSeatCodes?: ReadonlySet<SeatCode>;
  onSeatClick?: (code: SeatCode) => void;
  onPaintSeats?: (codes: ReadonlyArray<SeatCode>, group: ZoneGroup) => void;
  onSelectFixture?: (id: string | null) => void;
  onMoveFixture?: (id: string, x: number, y: number) => void;
  onClearPaint?: () => void;
  onSelectSeats?: (codes: SeatCode[]) => void;
  onMoveSeats?: (moves: ReadonlyArray<{ code: SeatCode; x: number; y: number }>) => void;
  onPlaceSeatAt?: (x: number, y: number) => void;
}) {
  const layoutConfig = useMemo(() => normalizeHallLayoutConfig(hall.layoutConfig, hall.zones), [hall.layoutConfig, hall.zones]);
  const cinema = useMemo(() => computeCinemaLayout(hall), [hall]);
  const zoneMap = useMemo(() => new Map(hall.zones.map((z) => [z.key, z])), [hall.zones]);

  const [zoom, setZoom] = useState(100);
  const [hoveredCode, setHoveredCode] = useState<SeatCode | null>(null);
  const [marquee, setMarquee] = useState<DragRect | null>(null);
  const [pendingSelection, setPendingSelection] = useState<{ codes: SeatCode[]; x: number; y: number } | null>(null);
  const [fixtureDrag, setFixtureDrag] = useState<FixtureDragState | null>(null);
  const [seatDrag, setSeatDrag] = useState<SeatDragState | null>(null);
  const justDraggedRef = useRef(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const twoFloors = layoutConfig.floors.length >= 2;
  const visibleSeats = useMemo(
    () => (activeFloor === 'all' ? cinema.seats : cinema.seats.filter((s) => s.floor === activeFloor)),
    [cinema.seats, activeFloor],
  );
  const visibleRows = useMemo(
    () => (activeFloor === 'all' ? cinema.rows : cinema.rows.filter((r) => r.floor === activeFloor)),
    [cinema.rows, activeFloor],
  );
  const visibleBlocks = useMemo(
    () => (activeFloor === 'all' ? cinema.blocks : cinema.blocks.filter((b) => b.floor === activeFloor)),
    [cinema.blocks, activeFloor],
  );
  const visibleFixtures = useMemo(
    () => (activeFloor === 'all' ? layoutConfig.fixtures : layoutConfig.fixtures.filter((f) => f.floor === activeFloor)),
    [layoutConfig.fixtures, activeFloor],
  );
  const visibleZones = useMemo(
    () => (activeFloor === 'all' ? hall.zones : hall.zones.filter((z) => (z.floor ?? 1) === activeFloor)),
    [hall.zones, activeFloor],
  );

  const showSeatText = cinema.seats.length <= 300 || zoom >= 140;

  const toSvgCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const el = stageRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.max(0, Math.min(cinema.width, ((clientX - rect.left) / rect.width) * cinema.width)),
      y: Math.max(0, Math.min(cinema.height, ((clientY - rect.top) / rect.height) * cinema.height)),
    };
  };

  const marqueeBounds = marquee
    ? {
        x: Math.min(marquee.startX, marquee.endX),
        y: Math.min(marquee.startY, marquee.endY),
        w: Math.abs(marquee.endX - marquee.startX),
        h: Math.abs(marquee.endY - marquee.startY),
      }
    : null;

  const marqueeCodes = useMemo(() => {
    if (!marqueeBounds || (marqueeBounds.w < 6 && marqueeBounds.h < 6)) return [];
    const { x, y, w, h } = marqueeBounds;
    return visibleSeats
      .filter((s) => {
        const cx = s.x + s.w / 2;
        const cy = s.y + s.h / 2;
        return cx >= x && cx <= x + w && cy >= y && cy <= y + h;
      })
      .map((s) => s.code);
  }, [marqueeBounds, visibleSeats]);

  const highlightedSet = useMemo(() => {
    const base = new Set<SeatCode>();
    if (marqueeCodes.length > 0) marqueeCodes.forEach((c) => base.add(c));
    else if (pendingSelection) pendingSelection.codes.forEach((c) => base.add(c));
    if (mode === 'design' && selectedSeatCodes) {
      selectedSeatCodes.forEach((c) => base.add(c));
    }
    return base;
  }, [marqueeCodes, pendingSelection, mode, selectedSeatCodes]);

  const fixturesEditable = mode === 'fixtures' || mode === 'design';

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    justDraggedRef.current = false;
    if ((e.target as HTMLElement).closest('[data-canvas-control]')) return;
    if (e.button !== 0) return;

    if (mode === 'design' && designTool === 'add_seat') {
      const pt = toSvgCoords(e.clientX, e.clientY);
      if (pt) {
        onPlaceSeatAt?.(Math.round(pt.x), Math.round(pt.y));
        justDraggedRef.current = true;
      }
      return;
    }

    if (mode !== 'paint' && !(mode === 'design' && designTool === 'select')) return;
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (!pt) return;
    setPendingSelection(null);
    setMarquee({ startX: pt.x, startY: pt.y, endX: pt.x, endY: pt.y });
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (fixtureDrag && fixturesEditable && onMoveFixture) {
      const pt = toSvgCoords(e.clientX, e.clientY);
      if (!pt) return;
      justDraggedRef.current = true;
      const nx = Math.round(Math.max(24, Math.min(cinema.width - 24, pt.x - fixtureDrag.offsetX)));
      const ny = Math.round(Math.max(20, Math.min(cinema.height - 20, pt.y - fixtureDrag.offsetY)));
      onMoveFixture(fixtureDrag.id, nx, ny);
      return;
    }
    if (seatDrag && mode === 'design' && onMoveSeats) {
      const pt = toSvgCoords(e.clientX, e.clientY);
      if (!pt) return;
      const dx = pt.x - seatDrag.startX;
      const dy = pt.y - seatDrag.startY;
      if (!seatDrag.moved && Math.hypot(dx, dy) <= 3) return;
      if (!seatDrag.moved) setSeatDrag((prev) => (prev ? { ...prev, moved: true } : null));
      justDraggedRef.current = true;
      onMoveSeats(
        seatDrag.origins.map((o) => ({
          code: o.code,
          x: Math.round(Math.max(32, Math.min(cinema.width - 32 - o.w, o.x + dx))),
          y: Math.round(Math.max(24, Math.min(cinema.height - 24 - o.h, o.y + dy))),
        })),
      );
      return;
    }
    if (marquee && (mode === 'paint' || mode === 'design')) {
      const pt = toSvgCoords(e.clientX, e.clientY);
      if (!pt) return;
      setMarquee((prev) => (prev ? { ...prev, endX: pt.x, endY: pt.y } : null));
    }
  };

  const handleStagePointerUp = () => {
    if (fixtureDrag) {
      setFixtureDrag(null);
      return;
    }
    if (seatDrag) {
      setSeatDrag(null);
      return;
    }
    if (marquee && mode === 'paint') {
      if (marqueeCodes.length > 0) {
        setPendingSelection({
          codes: marqueeCodes,
          x: Math.min(cinema.width - 180, Math.max(40, marquee.endX)),
          y: Math.max(24, marquee.endY),
        });
      }
      setMarquee(null);
      return;
    }
    if (marquee && mode === 'design') {
      if (marqueeBounds && (marqueeBounds.w >= 6 || marqueeBounds.h >= 6)) {
        justDraggedRef.current = true;
        onSelectFixture?.(null);
        onSelectSeats?.(marqueeCodes);
      } else {
        onSelectFixture?.(null);
        onSelectSeats?.([]);
      }
      setMarquee(null);
    }
  };

  const hoveredSeat = useMemo(
    () => (hoveredCode ? visibleSeats.find((s) => s.code === hoveredCode) ?? null : null),
    [hoveredCode, visibleSeats],
  );
  const hoveredGuest = hoveredSeat && occupantOf ? byId?.get(occupantOf.get(hoveredSeat.code)!) : undefined;

  return (
    <div className="space-y-2">
      {/* Screen-reader & accessible heading structure preserving zone headings */}
      <div className="sr-only">
        {visibleZones.map((zone) => (
          <section key={zone.key} aria-labelledby={`cinema-zone-${zone.key}`}>
            <h3 id={`cinema-zone-${zone.key}`}>{zone.name}</h3>
          </section>
        ))}
      </div>

      {/* Main Cinema Map Viewport */}
      <div className="relative overflow-auto rounded-control border border-line bg-surface-2 p-2">
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          onClick={(e) => {
            if (mode !== 'design') return;
            if ((e.target as HTMLElement).closest('[data-canvas-control]')) return;
            if (justDraggedRef.current) {
              justDraggedRef.current = false;
              return;
            }
            if (designTool === 'add_seat') {
              const pt = toSvgCoords(e.clientX, e.clientY) ?? { x: cinema.width / 2, y: Math.round(cinema.height * 0.55) };
              onPlaceSeatAt?.(Math.round(pt.x), Math.round(pt.y));
              return;
            }
            onSelectFixture?.(null);
            onSelectSeats?.([]);
          }}
          className={cn(
            'relative mx-auto select-none rounded-control border border-line bg-surface shadow-xs',
            mode === 'paint' || (mode === 'design' && designTool === 'add_seat') ? 'cursor-crosshair' : '',
          )}
          style={{
            width: `${zoom}%`,
            minWidth: cinema.architecture === 'ncc' ? '48rem' : '38rem',
            aspectRatio: `${cinema.width} / ${cinema.height}`,
          }}
        >
          {/* Architectural Vector Background */}
          <ArchitecturalSvg
            cinema={cinema}
            twoFloors={twoFloors}
            activeFloor={activeFloor}
            floorNames={layoutConfig.floors}
          />

          {/* Interactive Row & Block Paint Handles (visible in Paint or Design mode) */}
          {mode === 'paint' && (
            <>
              {visibleRows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  data-canvas-control="true"
                  title={`Tô nhanh cả hàng ${row.label} (${row.seatCodes.length} ghế)`}
                  onClick={() => onPaintSeats?.(row.seatCodes, activeBrush)}
                  style={{
                    left: `${(row.x / cinema.width) * 100}%`,
                    top: `${(row.y / cinema.height) * 100}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="absolute z-10 rounded-badge border border-control-border bg-surface px-1.5 py-0.5 text-2xs font-bold text-ink shadow-xs hover:bg-selected hover:text-link"
                >
                  {row.label}
                </button>
              ))}
              {visibleBlocks.map((block) => (
                <button
                  key={block.id}
                  type="button"
                  data-canvas-control="true"
                  title={`Tô cả khối ${block.label} (${block.seatCodes.length} ghế)`}
                  onClick={() => onPaintSeats?.(block.seatCodes, activeBrush)}
                  style={{
                    left: `${(block.x / cinema.width) * 100}%`,
                    top: `${(block.y / cinema.height) * 100}%`,
                    transform: 'translate(-50%, -100%)',
                  }}
                  className="absolute z-10 rounded-badge border border-line bg-surface-2 px-1.5 py-0.5 text-2xs font-semibold text-ink-2 shadow-xs hover:bg-selected hover:text-link whitespace-nowrap"
                >
                  {block.label}
                </button>
              ))}
            </>
          )}

          {mode === 'design' && visibleRows.map((row) => (
            <button
              key={row.id}
              type="button"
              data-canvas-control="true"
              title={`Chọn cả hàng ${row.label} (${row.seatCodes.length} ghế)`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectFixture?.(null);
                onSelectSeats?.(row.seatCodes);
              }}
              style={{
                left: `${(row.x / cinema.width) * 100}%`,
                top: `${(row.y / cinema.height) * 100}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="absolute z-10 rounded-badge border border-control-border bg-surface px-1.5 py-0.5 text-2xs font-bold text-ink shadow-xs hover:bg-selected hover:text-link"
            >
              {row.label}
            </button>
          ))}

          {/* Static Row Letters when not in Paint/Design mode */}
          {mode !== 'paint' && mode !== 'design' && visibleRows.map((row) => (
            <span
              key={row.id}
              aria-hidden="true"
              style={{
                left: `${(row.x / cinema.width) * 100}%`,
                top: `${(row.y / cinema.height) * 100}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="pointer-events-none absolute text-2xs font-semibold text-ink-muted"
            >
              {row.label}
            </span>
          ))}

          {/* Interactive Fixtures: Backdrop, Màn LED, Màn phụ, Loa, Standee, Bục, Khác */}
          {visibleFixtures.map((fixture) => (
            <FixtureOverlay
              key={fixture.id}
              fixture={fixture}
              cinema={cinema}
              editable={fixturesEditable}
              selected={fixturesEditable && selectedFixtureId === fixture.id}
              onClick={(e) => {
                if (!fixturesEditable) return;
                e.stopPropagation();
                if (justDraggedRef.current) {
                  justDraggedRef.current = false;
                  return;
                }
                onSelectFixture?.(fixture.id);
                onSelectSeats?.([]);
              }}
              onPointerDown={(e) => {
                if (!fixturesEditable) return;
                e.stopPropagation();
                justDraggedRef.current = false;
                onSelectFixture?.(fixture.id);
                onSelectSeats?.([]);
                const pt = toSvgCoords(e.clientX, e.clientY);
                if (!pt) return;
                const pos = fixtureCoords(fixture, cinema);
                setFixtureDrag({ id: fixture.id, offsetX: pt.x - pos.x, offsetY: pt.y - pos.y });
                stageRef.current?.setPointerCapture?.(e.pointerId);
              }}
            />
          ))}

          {/* Interactive Cinema Seats */}
          {visibleSeats.map((seat) => {
            const guestId = occupantOf?.get(seat.code);
            const guest = guestId ? byId?.get(guestId) : undefined;
            const zone = zoneMap.get(seat.zoneKey);
            const tone = seatTone(hall, zone, seat.code);
            const effectiveGroup = seatGroupOf(hall, seat.code);
            const isHighlighted = highlightedSet.has(seat.code);
            const label = mode === 'design'
              ? `Ghế ${seat.code} (${seat.zoneName}). Bấm để chọn hoặc kéo thả đổi vị trí`
              : guestId
                ? `Ghế ${seat.code}: ${guest ? `${guest.name}${guest.organization ? ` (${guest.organization})` : ''}` : 'đã xếp'}${interactive && mode === 'seat' ? '. Bấm để thay đổi' : ''}`
                : `Ghế trống ${seat.code}${interactive && mode === 'seat' ? '. Bấm để xếp đại biểu' : ''}`;

            return (
              <SeatButton
                key={seat.code}
                seat={seat}
                cinema={cinema}
                tone={tone}
                occupied={Boolean(guestId)}
                highlighted={isHighlighted}
                showText={showSeatText}
                draggableDesign={mode === 'design'}
                disabled={mode === 'seat' ? !interactive : mode === 'fixtures'}
                label={label}
                groupShort={effectiveGroup !== 'all' ? ZONE_GROUPS[effectiveGroup].short : undefined}
                onHover={(code) => setHoveredCode(code)}
                onPointerDown={(e) => {
                  if (mode !== 'design' || designTool !== 'select' || e.button !== 0) return;
                  e.stopPropagation();
                  justDraggedRef.current = false;
                  const pt = toSvgCoords(e.clientX, e.clientY);
                  if (!pt) return;
                  const activeOrigins = selectedSeatCodes?.has(seat.code)
                    ? visibleSeats.filter((s) => selectedSeatCodes.has(s.code)).map((s) => ({ code: s.code, x: s.x, y: s.y, w: s.w, h: s.h }))
                    : [{ code: seat.code, x: seat.x, y: seat.y, w: seat.w, h: seat.h }];
                  setSeatDrag({ startX: pt.x, startY: pt.y, moved: false, origins: activeOrigins });
                  stageRef.current?.setPointerCapture?.(e.pointerId);
                }}
                onClick={(e) => {
                  if (mode === 'design') {
                    e.stopPropagation();
                    if (justDraggedRef.current) {
                      justDraggedRef.current = false;
                      return;
                    }
                    onSelectFixture?.(null);
                    if (e.shiftKey || e.metaKey || e.ctrlKey) {
                      const next = new Set(selectedSeatCodes ?? []);
                      if (next.has(seat.code)) next.delete(seat.code);
                      else next.add(seat.code);
                      onSelectSeats?.([...next]);
                    } else {
                      onSelectSeats?.([seat.code]);
                    }
                    return;
                  }
                  if (mode === 'paint') {
                    onPaintSeats?.([seat.code], activeBrush);
                  } else if (mode === 'seat' && interactive) {
                    onSeatClick?.(seat.code);
                  }
                }}
              />
            );
          })}

          {/* Marquee Selection Rectangle */}
          {marqueeBounds && (
            <div
              aria-hidden="true"
              style={{
                left: `${(marqueeBounds.x / cinema.width) * 100}%`,
                top: `${(marqueeBounds.y / cinema.height) * 100}%`,
                width: `${(marqueeBounds.w / cinema.width) * 100}%`,
                height: `${(marqueeBounds.h / cinema.height) * 100}%`,
              }}
              className="pointer-events-none absolute z-20 rounded-control border-2 border-dashed border-focus bg-selected/45"
            />
          )}

          {/* Marquee Commit Popover */}
          {mode === 'paint' && pendingSelection && (
            <div
              data-canvas-control="true"
              style={{
                left: `${(pendingSelection.x / cinema.width) * 100}%`,
                top: `${(pendingSelection.y / cinema.height) * 100}%`,
              }}
              className="absolute z-30 flex flex-wrap items-center gap-2 rounded-popover border border-line bg-surface p-2 text-xs shadow-pop"
            >
              <span className="font-semibold text-ink">
                Đã chọn {pendingSelection.codes.length} ghế → {activeBrush === 'all' ? 'Xóa phân khu' : ZONE_GROUPS[activeBrush].short}
              </span>
              <Button
                type="button"
                onClick={() => {
                  onPaintSeats?.(pendingSelection.codes, activeBrush);
                  setPendingSelection(null);
                }}
              >
                Áp dụng
              </Button>
              <Button type="button" variant="ghost" onClick={() => setPendingSelection(null)}>Hủy</Button>
            </div>
          )}

          {/* Floating Seat Hover Tooltip */}
          {hoveredSeat && mode === 'seat' && (
            <div
              role="status"
              aria-live="polite"
              style={{
                left: `${Math.min(82, Math.max(18, ((hoveredSeat.x + hoveredSeat.w / 2) / cinema.width) * 100))}%`,
                top: `${Math.max(4, (hoveredSeat.y / cinema.height) * 100 - 2)}%`,
                transform: 'translate(-50%, -100%)',
              }}
              className="pointer-events-none absolute z-30 min-w-44 max-w-64 rounded-popover border border-line bg-surface px-2.5 py-1.5 text-xs shadow-pop"
            >
              <p className="font-semibold text-ink">
                {hoveredSeat.code} · {hoveredGuest ? hoveredGuest.name : 'Ghế trống'}
              </p>
              {hoveredGuest && (hoveredGuest.title || hoveredGuest.organization) && (
                <p className="truncate text-ink-muted">{[hoveredGuest.title, hoveredGuest.organization].filter(Boolean).join(', ')}</p>
              )}
              <p className="text-ink-2">
                {hoveredSeat.zoneName} · {ZONE_GROUPS[seatGroupOf(hall, hoveredSeat.code)].short}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Legend + Zoom Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface-2 px-3 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {mode !== 'design' && (
            <>
              {LEGEND_GROUPS.map((g) => (
                <span key={g} data-tone={GROUP_TONES[g]} className="inline-flex items-center gap-1 text-ink-2">
                  <span aria-hidden="true" className="size-2.5 rounded-badge border" style={{ background: 'var(--tone-solid)', borderColor: 'var(--tone-bd)' }} />
                  {ZONE_GROUPS[g].short}
                </span>
              ))}
              <span className="inline-flex items-center gap-1 text-ink-muted">
                <span aria-hidden="true" className="size-2.5 rounded-badge border border-line-strong bg-surface-2" />
                Chưa phân khu
              </span>
              <span aria-hidden="true" className="text-line">|</span>
            </>
          )}
          {FIXTURE_TYPE_VALUES.map((t) => (
            <span key={t} data-tone={FIXTURE_TYPES[t].tone} className="inline-flex items-center gap-1 text-ink-2">
              <Icon name={FIXTURE_TYPES[t].icon} size={12} />
              {FIXTURE_TYPES[t].short}
            </span>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {mode === 'paint' && onClearPaint && (
            <Button type="button" variant="ghost" onClick={onClearPaint}>Xóa hết màu</Button>
          )}
          <Button type="button" variant="secondary" disabled={zoom <= 75} onClick={() => setZoom((z) => Math.max(75, z - 25))} aria-label="Thu nhỏ sơ đồ">−</Button>
          <span className="min-w-12 text-center font-medium tabular-nums text-ink-2">{zoom}%</span>
          <Button type="button" variant="secondary" disabled={zoom >= 250} onClick={() => setZoom((z) => Math.min(250, z + 25))} aria-label="Phóng to sơ đồ">+</Button>
          <Button type="button" variant="ghost" onClick={() => setZoom(100)}>Vừa khung</Button>
        </div>
      </div>
    </div>
  );
}

function SeatButton({
  seat,
  cinema,
  tone,
  occupied,
  highlighted,
  showText,
  draggableDesign,
  disabled,
  label,
  groupShort,
  onHover,
  onPointerDown,
  onClick,
}: {
  seat: ComputedSeat;
  cinema: CinemaLayout;
  tone: string | null;
  occupied: boolean;
  highlighted: boolean;
  showText: boolean;
  draggableDesign?: boolean;
  disabled: boolean;
  label: string;
  groupShort?: string;
  onHover: (code: SeatCode | null) => void;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const style: React.CSSProperties = {
    left: `${(seat.x / cinema.width) * 100}%`,
    top: `${(seat.y / cinema.height) * 100}%`,
    width: `${(seat.w / cinema.width) * 100}%`,
    height: `${(seat.h / cinema.height) * 100}%`,
    background: occupied
      ? tone ? 'var(--tone-solid)' : 'var(--primary)'
      : tone ? 'var(--tone-bg)' : 'var(--surface-2)',
    borderColor: occupied
      ? tone ? 'var(--tone-solid)' : 'var(--primary)'
      : tone ? 'var(--tone-bd)' : 'var(--control-border)',
    color: occupied
      ? tone ? 'var(--tone-on-solid)' : 'var(--on-primary)'
      : tone ? 'var(--tone-fg)' : 'var(--ink-2)',
    outline: highlighted ? '2px solid var(--focus)' : undefined,
    outlineOffset: highlighted ? '1px' : undefined,
  };

  return (
    <button
      type="button"
      data-canvas-control={draggableDesign ? 'true' : undefined}
      disabled={disabled}
      aria-label={label}
      title={groupShort ? `${label} · ${groupShort}` : label}
      data-tone={tone ?? undefined}
      onMouseEnter={() => onHover(seat.code)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(seat.code)}
      onBlur={() => onHover(null)}
      onPointerDown={onPointerDown}
      onClick={onClick}
      style={style}
      className={cn(
        'absolute flex items-center justify-center overflow-hidden rounded-t-control rounded-b-badge border border-b-2 text-2xs font-semibold tabular-nums leading-none transition-transform enabled:hover:z-20 enabled:hover:scale-110 disabled:cursor-default',
        draggableDesign ? 'cursor-grab active:cursor-grabbing' : '',
      )}
    >
      {showText && <span>{String(seat.seatNum).padStart(2, '0')}</span>}
      {occupied && !showText && (
        <span aria-hidden="true" className="size-1 rounded-full bg-surface" />
      )}
    </button>
  );
}

function FixtureOverlay({
  fixture,
  cinema,
  editable,
  selected,
  onClick,
  onPointerDown,
}: {
  fixture: HallFixture;
  cinema: CinemaLayout;
  editable: boolean;
  selected: boolean;
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}) {
  const meta = FIXTURE_TYPES[fixture.type];
  const { x, y, rotation, width } = fixtureCoords(fixture, cinema);
  const wPct = Math.max(4, Math.min(45, (width / cinema.width) * 100));

  return (
    <div
      data-tone={meta.tone}
      data-canvas-control={editable ? 'true' : undefined}
      role={editable ? 'button' : undefined}
      tabIndex={editable ? 0 : undefined}
      aria-label={`${meta.label}: ${fixture.label} (${FIXTURE_POSITIONS[fixture.position].short})`}
      title={`${meta.label}: ${fixture.label}${fixture.note ? ` · ${fixture.note}` : ''}${editable ? ' (Bấm chọn hoặc kéo thả để di chuyển)' : ''}`}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onKeyDown={(e) => {
        if (editable && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick(e as unknown as React.MouseEvent<HTMLDivElement>);
        }
      }}
      style={{
        left: `${(x / cinema.width) * 100}%`,
        top: `${(y / cinema.height) * 100}%`,
        width: `${wPct}%`,
        transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
        background: 'var(--tone-solid)',
        color: 'var(--tone-on-solid)',
        borderColor: selected ? 'var(--focus)' : 'var(--tone-bd)',
        outline: selected ? '2px solid var(--focus)' : undefined,
        outlineOffset: selected ? '2px' : undefined,
      }}
      className={cn(
        'absolute z-10 flex items-center justify-center gap-1 rounded-control border px-1.5 py-0.5 text-center text-2xs font-semibold shadow-xs',
        editable ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none',
      )}
    >
      <Icon name={meta.icon} size={11} />
      <span className="truncate">{fixture.label}</span>
    </div>
  );
}

function ArchitecturalSvg({
  cinema,
  twoFloors,
  activeFloor,
  floorNames,
}: {
  cinema: CinemaLayout;
  twoFloors: boolean;
  activeFloor: 'all' | number;
  floorNames: ReadonlyArray<{ level: number; name: string }>;
}) {
  const { architecture, width, height } = cinema;
  const f1Name = floorNames.find((f) => f.level === 1)?.name ?? 'Tầng 1 (Sàn chính)';
  const f2Name = floorNames.find((f) => f.level === 2)?.name ?? 'Tầng 2 (Ban công)';

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="pointer-events-none block h-full w-full"
      aria-hidden="true"
    >
      <defs>
        <pattern id="hall-dot-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="0.9" fill="var(--line)" />
        </pattern>
      </defs>
      <rect x="0" y="0" width={width} height={height} fill="url(#hall-dot-grid)" opacity="0.65" />
      {/* Unified rectangular auditorium frame */}
      <rect x="24" y="16" width={width - 48} height={height - 32} rx="10" fill="none" stroke="var(--line-strong)" strokeWidth="2.5" />

      {architecture === 'ubnd' && (
        <>
          {/* Red carpeted rectangular stage */}
          <g data-tone="red">
            <rect x="80" y="26" width="840" height="148" rx="8" fill="var(--tone-solid)" opacity="0.92" />
          </g>
          {/* Presidium table & 5 chairs + lectern */}
          <rect x="366" y="72" width="268" height="22" rx="4" fill="var(--surface)" stroke="var(--line)" />
          {[395, 447, 500, 553, 605].map((cx) => (
            <rect key={cx} x={cx - 12} y="56" width="24" height="14" rx="4" fill="var(--surface-3)" stroke="var(--line-strong)" />
          ))}
          <text x="500" y="114" textAnchor="middle" fill="var(--on-solid)" fontSize="13" fontWeight="700">
            SÂN KHẤU · BÀN CHỦ TỌA
          </text>
          <rect x="740" y="130" width="38" height="28" rx="4" fill="var(--surface-3)" stroke="var(--line-strong)" />
          <text x="759" y="148" textAnchor="middle" fill="var(--ink)" fontSize="9" fontWeight="600">Bục</text>

          {/* Floor 1 Header */}
          {(activeFloor === 'all' || activeFloor === 1) && (
            <g>
              <rect x="370" y="188" width="260" height="22" rx="11" fill="var(--surface-2)" stroke="var(--line)" />
              <text x="500" y="203" textAnchor="middle" fill="var(--ink-2)" fontSize="11" fontWeight="700">
                {f1Name.toUpperCase()} · HÀNG A–I
              </text>
            </g>
          )}

          {/* Balcony rail + Floor 2 + Technical booths */}
          {(activeFloor === 'all' || activeFloor === 2) && twoFloors && (
            <g>
              <line x1="36" y1="490" x2={width - 36} y2="490" stroke="var(--line-strong)" strokeWidth="3" />
              <rect x="370" y="498" width="260" height="22" rx="11" fill="var(--surface-2)" stroke="var(--line)" />
              <text x="500" y="513" textAnchor="middle" fill="var(--ink-2)" fontSize="11" fontWeight="700">
                {f2Name.toUpperCase()} · HÀNG J–L
              </text>
              <rect x="84" y="530" width="66" height="84" rx="6" fill="var(--surface-2)" stroke="var(--line)" />
              <text x="117" y="574" textAnchor="middle" fill="var(--ink-muted)" fontSize="10" fontWeight="600">Kỹ thuật</text>
              <rect x="850" y="530" width="66" height="84" rx="6" fill="var(--surface-2)" stroke="var(--line)" />
              <text x="883" y="574" textAnchor="middle" fill="var(--ink-muted)" fontSize="10" fontWeight="600">Kỹ thuật</text>
            </g>
          )}

          {/* Tea break / Foyer zone */}
          <rect x="130" y="646" width="740" height="86" rx="8" fill="var(--surface-2)" stroke="var(--line)" strokeDasharray="5 4" />
          <text x="500" y="668" textAnchor="middle" fill="var(--ink-muted)" fontSize="11" fontWeight="700">
            KHU VỰC TIỆC TRÀ &amp; SẢNH CHECK-IN
          </text>
          {[320, 500, 680].map((tx) => (
            <g key={tx}>
              <circle cx={tx} cy="702" r="14" fill="var(--surface)" stroke="var(--line-strong)" />
              <circle cx={tx - 20} cy="702" r="4" fill="var(--surface-3)" stroke="var(--line)" />
              <circle cx={tx + 20} cy="702" r="4" fill="var(--surface-3)" stroke="var(--line)" />
            </g>
          ))}
        </>
      )}

      {architecture === 'ncc' && (
        <>
          {/* Wide Navy Stage */}
          <rect x="160" y="24" width="880" height="82" rx="8" fill="var(--hero-1)" />
          <text x="600" y="84" textAnchor="middle" fill="var(--on-hero)" fontSize="14" fontWeight="700">
            SÂN KHẤU CHÍNH (STAGE)
          </text>

          <text x="600" y="122" textAnchor="middle" fill="var(--ink-muted)" fontSize="11" fontWeight="700">
            KHỐI TRƯỚC (HÀNG C–J)
          </text>

          {/* Horizontal Corridor */}
          <rect x="44" y="268" width="1112" height="48" rx="6" fill="var(--surface-2)" stroke="var(--line)" strokeDasharray="5 4" />
          <text x="128" y="296" textAnchor="start" fill="var(--ink-2)" fontSize="11" fontWeight="600">
            ← Lối vào hành lang Tầng 2
          </text>
          <text x="1072" y="296" textAnchor="end" fill="var(--ink-2)" fontSize="11" fontWeight="600">
            Lối vào hành lang Tầng 2 →
          </text>

          <text x="600" y="332" textAnchor="middle" fill="var(--ink-muted)" fontSize="11" fontWeight="700">
            KHỐI SAU (HÀNG K–BB)
          </text>

          {/* FOH Sound/Light Booth */}
          <rect x="438" y="642" width="324" height="46" rx="8" fill="var(--surface-3)" stroke="var(--line-strong)" />
          <text x="600" y="670" textAnchor="middle" fill="var(--ink)" fontSize="12" fontWeight="700">
            FOH (Kỹ thuật âm thanh / ánh sáng)
          </text>
        </>
      )}

      {architecture === 'generic' && (
        <>
          <rect x="140" y="26" width="720" height="72" rx="8" fill="var(--hero-1)" />
          <text x="500" y="68" textAnchor="middle" fill="var(--on-hero)" fontSize="14" fontWeight="700">
            SÂN KHẤU CHÍNH
          </text>
          {twoFloors && cinema.floorBounds[2] && (
            <g>
              <line
                x1="36"
                y1={cinema.floorBounds[2].yMin - 16}
                x2={width - 36}
                y2={cinema.floorBounds[2].yMin - 16}
                stroke="var(--line-strong)"
                strokeWidth="2.5"
              />
              <text
                x="500"
                y={cinema.floorBounds[2].yMin - 4}
                textAnchor="middle"
                fill="var(--ink-2)"
                fontSize="11"
                fontWeight="700"
              >
                {f2Name.toUpperCase()}
              </text>
            </g>
          )}
        </>
      )}
    </svg>
  );
}
