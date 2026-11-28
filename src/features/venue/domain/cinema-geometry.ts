// Pure 2D cinema-floorplan coordinate calculator for any EventHall or HallTemplate.
// Computes exact (x, y, w, h) coordinates for every seat, row handle, zone block handle,
// floor bounds, and default equipment placement without touching seat codes.

import type { SeatCode } from '@/core/brand';
import type { EventHall, FixturePosition, HallArchitecture, HallFixture, HallZone } from '../contract';
import { normalizeHallLayoutConfig, resizeSeatLayout, seatCodes } from './halls';

export interface ComputedSeat {
  code: SeatCode;
  zoneKey: string;
  zoneName: string;
  floor: number;
  rowLabel: string;
  seatNum: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ComputedRowHandle {
  id: string;
  label: string;
  floor: number;
  x: number;
  y: number;
  seatCodes: SeatCode[];
}

export interface ComputedBlockHandle {
  id: string;
  zoneKey: string;
  label: string;
  floor: number;
  x: number;
  y: number;
  seatCodes: SeatCode[];
}

export interface CinemaLayout {
  architecture: HallArchitecture;
  width: number;
  height: number;
  seats: ComputedSeat[];
  rows: ComputedRowHandle[];
  blocks: ComputedBlockHandle[];
  floorBounds: Record<number, { yMin: number; yMax: number }>;
}

const UBND_FLOOR1_KEYS = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']);
const UBND_FLOOR2_KEYS = new Set(['J', 'K', 'L']);
const NCC_ALL_KEYS = new Set(['T1', 'G1', 'P1', 'T2N', 'T2T', 'G2', 'P2T', 'P2N']);
const NCC_FRONT_LABELS = ['C', 'D', 'E', 'F', 'G', 'H', 'J'];
const NCC_BACK_LABELS = ['K', 'L', 'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'BB'];

export function detectArchitecture(hall: Pick<EventHall, 'zones' | 'layoutConfig'>): HallArchitecture {
  const explicit = hall.layoutConfig?.architecture;
  const keys = new Set(hall.zones.map((z) => z.key));
  if (explicit === 'ubnd' || ([...keys].some((k) => UBND_FLOOR1_KEYS.has(k)) && keys.has('J') && keys.has('A'))) {
    if (hall.zones.some((z) => UBND_FLOOR1_KEYS.has(z.key) || UBND_FLOOR2_KEYS.has(z.key))) return 'ubnd';
  }
  if (explicit === 'ncc' || (keys.has('T1') && keys.has('G1') && keys.has('P1') && keys.has('G2'))) {
    if (hall.zones.some((z) => NCC_ALL_KEYS.has(z.key))) return 'ncc';
  }
  return 'generic';
}

function recordBound(bounds: Record<number, { yMin: number; yMax: number }>, floor: number, yMin: number, yMax: number) {
  const prev = bounds[floor];
  bounds[floor] = prev
    ? { yMin: Math.min(prev.yMin, yMin), yMax: Math.max(prev.yMax, yMax) }
    : { yMin, yMax };
}

function layoutExtraZones(
  extras: ReadonlyArray<HallZone>,
  startY: number,
  width: number,
  seats: ComputedSeat[],
  rows: ComputedRowHandle[],
  blocks: ComputedBlockHandle[],
  floorBounds: Record<number, { yMin: number; yMax: number }>,
): number {
  let cursorY = startY;
  for (const zone of extras) {
    const floor = zone.floor ?? 1;
    const layout = resizeSeatLayout(zone.seatLayout, zone.seatCount);
    const codes = seatCodes(zone);
    const cols = Math.max(1, layout.columns);
    const maxCol = Math.max(cols, ...layout.seats.map((s) => s.column));
    const maxRow = Math.max(1, ...layout.seats.map((s) => s.row));
    const pitchX = maxCol > 16 ? 24 : 32;
    const seatW = maxCol > 16 ? 19 : 25;
    const seatH = maxCol > 16 ? 18 : 22;
    const pitchY = maxCol > 16 ? 26 : 30;
    const totalW = (maxCol - 1) * pitchX + seatW;
    const baseX = Math.max(96, (width - totalW) / 2);

    blocks.push({
      id: `block-${zone.key}`,
      zoneKey: zone.key,
      label: zone.name,
      floor,
      x: width / 2,
      y: cursorY,
      seatCodes: [...codes],
    });
    cursorY += 20;

    const rowMap = new Map<number, { codes: SeatCode[]; minX: number; avgY: number }>();
    for (const pos of layout.seats) {
      const code = codes[pos.seat - 1];
      if (!code) continue;
      const sx = typeof pos.x === 'number' && Number.isFinite(pos.x) ? pos.x : baseX + (pos.column - 1) * pitchX;
      const sy = typeof pos.y === 'number' && Number.isFinite(pos.y) ? pos.y : cursorY + (pos.row - 1) * pitchY;
      seats.push({
        code,
        zoneKey: zone.key,
        zoneName: zone.name,
        floor,
        rowLabel: `${zone.key}${maxRow > 1 ? `·H${pos.row}` : ''}`,
        seatNum: pos.seat,
        x: sx,
        y: sy,
        w: seatW,
        h: seatH,
      });
      const prev = rowMap.get(pos.row);
      if (prev) {
        prev.codes.push(code);
        prev.minX = Math.min(prev.minX, sx);
        prev.avgY = (prev.avgY * (prev.codes.length - 1) + sy) / prev.codes.length;
      } else {
        rowMap.set(pos.row, { codes: [code], minX: sx, avgY: sy });
      }
      recordBound(floorBounds, floor, sy - 4, sy + seatH + 4);
    }

    for (let r = 1; r <= maxRow; r++) {
      const rowData = rowMap.get(r);
      if (!rowData || rowData.codes.length === 0) continue;
      rows.push({
        id: `row-${zone.key}-${r}`,
        label: maxRow > 1 ? `${zone.key}${r}` : zone.key,
        floor,
        x: Math.max(40, rowData.minX - 24),
        y: rowData.avgY + seatH / 2,
        seatCodes: rowData.codes,
      });
    }

    const blockEnd = cursorY + maxRow * pitchY;
    recordBound(floorBounds, floor, cursorY - 20, blockEnd);
    cursorY = blockEnd + 22;
  }
  return cursorY;
}

function computeUbndLayout(hall: Pick<EventHall, 'zones' | 'layoutConfig'>): CinemaLayout {
  const width = 1000;
  const seats: ComputedSeat[] = [];
  const rows: ComputedRowHandle[] = [];
  const blocks: ComputedBlockHandle[] = [];
  const floorBounds: Record<number, { yMin: number; yMax: number }> = {};

  // 22 columns across 3 wings symmetrically centered around x = 500:
  // cols 1..6 -> 191..353; aisle 353..391; cols 8..15 -> 391..609; aisle 609..647; cols 17..22 -> 647..809.
  const seatW = 22;
  const seatH = 20;
  const pitchX = 28;
  const pitchY = 28;
  const colX = (col: number) => {
    if (col <= 6) return 191 + (col - 1) * pitchX;
    if (col <= 15) return 391 + (col - 8) * pitchX;
    return 647 + (col - 17) * pitchX;
  };
  const balconyX = (col: number) => 195 + (col - 1) * pitchX;

  const extras: HallZone[] = [];
  const rowKeys1 = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
  const rowKeys2 = ['J', 'K', 'L'];

  for (const zone of hall.zones) {
    const floor = zone.floor ?? 1;
    const layout = resizeSeatLayout(zone.seatLayout, zone.seatCount);
    const codes = seatCodes(zone);
    const f1Idx = rowKeys1.indexOf(zone.key);
    const f2Idx = rowKeys2.indexOf(zone.key);
    const isStandardF1 = f1Idx >= 0 && floor === 1 && layout.columns === 22 && layout.seats.every((s) => s.row === 1);
    const isStandardF2 = f2Idx >= 0 && floor === 2 && layout.columns === 22 && layout.seats.every((s) => s.row === 1);

    if (isStandardF1) {
      const y = 218 + f1Idx * pitchY;
      const zoneCodes: SeatCode[] = [];
      for (const pos of layout.seats) {
        const code = codes[pos.seat - 1];
        if (!code) continue;
        zoneCodes.push(code);
        const sx = typeof pos.x === 'number' && Number.isFinite(pos.x) ? pos.x : colX(pos.column);
        const sy = typeof pos.y === 'number' && Number.isFinite(pos.y) ? pos.y : y;
        seats.push({
          code,
          zoneKey: zone.key,
          zoneName: zone.name,
          floor: 1,
          rowLabel: zone.key,
          seatNum: pos.seat,
          x: sx,
          y: sy,
          w: seatW,
          h: seatH,
        });
      }
      rows.push({ id: `row-${zone.key}`, label: zone.key, floor: 1, x: 160, y: y + seatH / 2, seatCodes: zoneCodes });
      blocks.push({ id: `block-${zone.key}`, zoneKey: zone.key, label: zone.name, floor: 1, x: 500, y, seatCodes: zoneCodes });
      recordBound(floorBounds, 1, 198, y + seatH);
    } else if (isStandardF2) {
      const y = 532 + f2Idx * pitchY;
      const zoneCodes: SeatCode[] = [];
      for (const pos of layout.seats) {
        const code = codes[pos.seat - 1];
        if (!code) continue;
        zoneCodes.push(code);
        const sx = typeof pos.x === 'number' && Number.isFinite(pos.x) ? pos.x : balconyX(pos.column);
        const sy = typeof pos.y === 'number' && Number.isFinite(pos.y) ? pos.y : y;
        seats.push({
          code,
          zoneKey: zone.key,
          zoneName: zone.name,
          floor: 2,
          rowLabel: zone.key,
          seatNum: pos.seat,
          x: sx,
          y: sy,
          w: seatW,
          h: seatH,
        });
      }
      rows.push({ id: `row-${zone.key}`, label: zone.key, floor: 2, x: 170, y: y + seatH / 2, seatCodes: zoneCodes });
      blocks.push({ id: `block-${zone.key}`, zoneKey: zone.key, label: zone.name, floor: 2, x: 500, y, seatCodes: zoneCodes });
      recordBound(floorBounds, 2, 506, y + seatH);
    } else {
      extras.push(zone);
    }
  }

  const maxSeatBottom = seats.reduce((m, s) => Math.max(m, s.y + s.h), 0);
  let height = Math.max(780, maxSeatBottom + 56);
  if (extras.length > 0) {
    height = Math.max(height, layoutExtraZones(extras, 780, width, seats, rows, blocks, floorBounds) + 20);
  }
  return { architecture: 'ubnd', width, height, seats, rows, blocks, floorBounds };
}

function computeNccLayout(hall: Pick<EventHall, 'zones' | 'layoutConfig'>): CinemaLayout {
  const width = 1200;
  const seats: ComputedSeat[] = [];
  const rows: ComputedRowHandle[] = [];
  const blocks: ComputedBlockHandle[] = [];
  const floorBounds: Record<number, { yMin: number; yMax: number }> = {};

  const frontSpec: Record<string, { startX: number; label: string }> = {
    T1: { startX: 93, label: 'Trước · Trái' },
    G1: { startX: 481, label: 'Trước · Giữa' },
    P1: { startX: 771, label: 'Trước · Phải' },
  };
  const backSpec: Record<string, { startX: number; rowOffset: number; label: string }> = {
    T2N: { startX: 56, rowOffset: 1, label: 'Sau · Trái ngoài' },
    T2T: { startX: 169, rowOffset: 0, label: 'Sau · Trái trong' },
    G2: { startX: 460, rowOffset: 0, label: 'Sau · Giữa' },
    P2T: { startX: 775, rowOffset: 0, label: 'Sau · Phải trong' },
    P2N: { startX: 1059, rowOffset: 1, label: 'Sau · Phải ngoài' },
  };

  const frontRowMap = new Map<number, SeatCode[]>();
  const backRowMap = new Map<number, SeatCode[]>();
  const extras: HallZone[] = [];

  for (const zone of hall.zones) {
    const floor = zone.floor ?? 1;
    const layout = resizeSeatLayout(zone.seatLayout, zone.seatCount);
    const codes = seatCodes(zone);

    if (zone.key in frontSpec && floor === 1) {
      const spec = frontSpec[zone.key]!;
      const pitchX = 14;
      const pitchY = 15.5;
      const seatW = 10.5;
      const seatH = 11.5;
      const zoneCodes: SeatCode[] = [];
      let minX = spec.startX;
      let maxX = spec.startX;

      for (const pos of layout.seats) {
        const code = codes[pos.seat - 1];
        if (!code) continue;
        zoneCodes.push(code);
        const sx = typeof pos.x === 'number' && Number.isFinite(pos.x) ? pos.x : spec.startX + (pos.column - 1) * pitchX;
        const sy = typeof pos.y === 'number' && Number.isFinite(pos.y) ? pos.y : 148 + (pos.row - 1) * pitchY;
        minX = Math.min(minX, sx);
        maxX = Math.max(maxX, sx + seatW);
        seats.push({
          code,
          zoneKey: zone.key,
          zoneName: zone.name,
          floor,
          rowLabel: NCC_FRONT_LABELS[pos.row - 1] ?? `H${pos.row}`,
          seatNum: pos.seat,
          x: sx,
          y: sy,
          w: seatW,
          h: seatH,
        });
        frontRowMap.set(pos.row, [...(frontRowMap.get(pos.row) ?? []), code]);
      }
      blocks.push({ id: `block-${zone.key}`, zoneKey: zone.key, label: spec.label, floor, x: (minX + maxX) / 2, y: 132, seatCodes: zoneCodes });
      recordBound(floorBounds, floor, 124, 260);
    } else if (zone.key in backSpec && floor === 1) {
      const spec = backSpec[zone.key]!;
      const pitchX = 12.2;
      const pitchY = 15;
      const seatW = 9.5;
      const seatH = 11.5;
      const zoneCodes: SeatCode[] = [];
      let minX = spec.startX;
      let maxX = spec.startX;

      for (const pos of layout.seats) {
        const code = codes[pos.seat - 1];
        if (!code) continue;
        zoneCodes.push(code);
        const visualRow = pos.row + spec.rowOffset;
        const sx = typeof pos.x === 'number' && Number.isFinite(pos.x) ? pos.x : spec.startX + (pos.column - 1) * pitchX;
        const sy = typeof pos.y === 'number' && Number.isFinite(pos.y) ? pos.y : 354 + (visualRow - 1) * pitchY;
        minX = Math.min(minX, sx);
        maxX = Math.max(maxX, sx + seatW);
        seats.push({
          code,
          zoneKey: zone.key,
          zoneName: zone.name,
          floor,
          rowLabel: NCC_BACK_LABELS[visualRow - 1] ?? `H${visualRow}`,
          seatNum: pos.seat,
          x: sx,
          y: sy,
          w: seatW,
          h: seatH,
        });
        backRowMap.set(visualRow, [...(backRowMap.get(visualRow) ?? []), code]);
      }
      blocks.push({ id: `block-${zone.key}`, zoneKey: zone.key, label: spec.label, floor, x: (minX + maxX) / 2, y: 338, seatCodes: zoneCodes });
      recordBound(floorBounds, floor, 330, 616);
    } else {
      extras.push(zone);
    }
  }

  for (const [r, rowCodes] of frontRowMap) {
    rows.push({
      id: `row-front-${r}`,
      label: NCC_FRONT_LABELS[r - 1] ?? `H${r}`,
      floor: 1,
      x: 455,
      y: 148 + (r - 1) * 15.5 + 5.75,
      seatCodes: rowCodes,
    });
  }
  for (const [r, rowCodes] of backRowMap) {
    rows.push({
      id: `row-back-${r}`,
      label: NCC_BACK_LABELS[r - 1] ?? `H${r}`,
      floor: 1,
      x: 442,
      y: 354 + (r - 1) * 15 + 5.75,
      seatCodes: rowCodes,
    });
  }

  const maxSeatBottom = seats.reduce((m, s) => Math.max(m, s.y + s.h), 0);
  let height = Math.max(760, maxSeatBottom + 56);
  if (extras.length > 0) {
    height = Math.max(height, layoutExtraZones(extras, 730, width, seats, rows, blocks, floorBounds) + 20);
  }
  return { architecture: 'ncc', width, height, seats, rows, blocks, floorBounds };
}

function computeGenericLayout(hall: Pick<EventHall, 'zones' | 'layoutConfig'>): CinemaLayout {
  const width = 1000;
  const seats: ComputedSeat[] = [];
  const rows: ComputedRowHandle[] = [];
  const blocks: ComputedBlockHandle[] = [];
  const floorBounds: Record<number, { yMin: number; yMax: number }> = {};
  const cfg = normalizeHallLayoutConfig(hall.layoutConfig, hall.zones);

  let cursorY = 152;
  for (const floor of cfg.floors) {
    const floorZones = hall.zones.filter((z) => (z.floor ?? 1) === floor.level);
    if (floor.level > 1) cursorY += 34;
    if (floorZones.length === 0) {
      recordBound(floorBounds, floor.level, cursorY - 24, cursorY + 30);
      cursorY += 44;
    } else {
      const startFloorY = cursorY - 20;
      cursorY = layoutExtraZones(floorZones, cursorY, width, seats, rows, blocks, floorBounds);
      recordBound(floorBounds, floor.level, startFloorY, cursorY - 12);
    }
  }
  const maxSeatBottom = seats.reduce((m, s) => Math.max(m, s.y + s.h), 0);
  const height = Math.max(480, cursorY + 70, maxSeatBottom + 64);
  return { architecture: 'generic', width, height, seats, rows, blocks, floorBounds };
}

export function computeCinemaLayout(hall: Pick<EventHall, 'zones' | 'layoutConfig'>): CinemaLayout {
  const arch = detectArchitecture(hall);
  if (arch === 'ubnd') return computeUbndLayout(hall);
  if (arch === 'ncc') return computeNccLayout(hall);
  return computeGenericLayout(hall);
}

const DEFAULT_FIXTURE_COORDS: Readonly<Record<FixturePosition, (w: number, h: number) => { x: number; y: number; rotation: number }>> = {
  stage_center: (w) => ({ x: w / 2, y: 46, rotation: 0 }),
  stage_left: (w) => ({ x: w * 0.14, y: 86, rotation: -24 }),
  stage_right: (w) => ({ x: w * 0.86, y: 86, rotation: 24 }),
  wall_left: (w, h) => ({ x: Math.max(56, w * 0.08), y: h * 0.44, rotation: 0 }),
  wall_right: (w, h) => ({ x: Math.min(w - 56, w * 0.92), y: h * 0.44, rotation: 0 }),
  balcony_front: (w, h) => ({ x: w / 2, y: h * 0.65, rotation: 0 }),
  hall_back: (w, h) => ({ x: w / 2, y: h - 90, rotation: 0 }),
  foyer: (w, h) => ({ x: w / 2, y: h - 38, rotation: 0 }),
};

export function fixtureCoords(
  fixture: HallFixture,
  layout: Pick<CinemaLayout, 'width' | 'height'>,
): { x: number; y: number; rotation: number; width: number } {
  const fallback = DEFAULT_FIXTURE_COORDS[fixture.position](layout.width, layout.height);
  const defaultWidth = fixture.type === 'led' || fixture.type === 'backdrop'
    ? 220
    : fixture.type === 'side_screen'
      ? 116
      : fixture.type === 'other'
        ? 84
        : fixture.type === 'podium'
          ? 56
          : 48;
  return {
    x: fixture.x ?? fallback.x,
    y: fixture.y ?? fallback.y,
    rotation: fixture.rotation ?? fallback.rotation,
    width: fixture.width ?? defaultWidth,
  };
}
