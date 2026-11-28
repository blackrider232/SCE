// Quick-generate rectangular hall builder: turns simple capacity + equipment counts into a full
// cinema-ready HallTemplateDraft with valid zones, unique grid cells, explicit 2D coordinates, and fixtures.

import type { FixturePosition, FixtureType, HallFixture, HallFloor, HallZone, SeatPosition } from '../contract';
import {
  computeRowSeatCoords, DEFAULT_SINGLE_FLOOR, DEFAULT_TWO_FLOORS, FIXTURE_TYPES,
  MAX_SEATS_PER_ROW, MAX_SEATS_PER_ZONE, MAX_ZONES, nextZone,
} from './halls';
import type { HallTemplateDraft } from './schemas';

export interface HallGeneratorSpec {
  name: string;
  location: string;
  description: string;
  floors: 1 | 2;
  seatCount: number;
  seatsPerRow: number;
  aisles: 0 | 1 | 2;
  ledCount: number;
  sideScreenCount: number;
  backdropCount: number;
  speakerCount: number;
  standeeCount: number;
  podiumCount: number;
  otherCount: number;
}

export const DEFAULT_GENERATOR_SPEC: HallGeneratorSpec = {
  name: '',
  location: '',
  description: '',
  floors: 1,
  seatCount: 120,
  seatsPerRow: 12,
  aisles: 1,
  ledCount: 1,
  sideScreenCount: 2,
  backdropCount: 0,
  speakerCount: 2,
  standeeCount: 2,
  podiumCount: 1,
  otherCount: 0,
};

function chunkSeatRows(totalSeats: number, perRow: number): number[] {
  const rows: number[] = [];
  let left = totalSeats;
  while (left > 0) {
    const n = Math.min(perRow, left);
    rows.push(n);
    left -= n;
  }
  return rows;
}

export function generateHallDraft(spec: HallGeneratorSpec): HallTemplateDraft {
  const width = 1000;
  const totalSeats = Math.max(1, Math.min(2000, Math.trunc(spec.seatCount) || 1));
  const perRow = Math.max(1, Math.min(MAX_SEATS_PER_ROW, Math.trunc(spec.seatsPerRow) || 12));
  const wantTwoFloors = spec.floors === 2 && totalSeats >= 2;
  const floor1Target = wantTwoFloors ? Math.max(1, Math.round(totalSeats * 0.72)) : totalSeats;
  const floor2Target = wantTwoFloors ? totalSeats - floor1Target : 0;

  const floor1Rows = chunkSeatRows(floor1Target, perRow);
  const floor2Rows = floor2Target > 0 ? chunkSeatRows(floor2Target, perRow) : [];
  const totalRows = floor1Rows.length + floor2Rows.length;

  const pitchY = totalRows > 24 ? 22 : totalRows > 14 ? 26 : 30;
  const startY = 142;

  const rowGeoms: Array<{ floor: number; count: number; y: number; coords: Array<{ x: number; y: number }> }> = [];
  let cursorY = startY;
  for (const count of floor1Rows) {
    rowGeoms.push({ floor: 1, count, y: cursorY, coords: computeRowSeatCoords(count, width, cursorY, spec.aisles) });
    cursorY += pitchY;
  }
  if (floor2Rows.length > 0) {
    cursorY += 48;
    for (const count of floor2Rows) {
      rowGeoms.push({ floor: 2, count, y: cursorY, coords: computeRowSeatCoords(count, width, cursorY, spec.aisles) });
      cursorY += pitchY;
    }
  }
  const hallHeight = Math.max(500, cursorY + 84);

  // Merge rows per floor only when row count exceeds MAX_ZONES (26).
  const minRowsPerZone = Math.max(1, Math.ceil(totalRows / MAX_ZONES));
  const zones: HallZone[] = [];
  let globalRowOffset = 0;

  for (const floorNum of [1, 2] as const) {
    const fRows = rowGeoms.filter((r) => r.floor === floorNum);
    if (fRows.length === 0) continue;
    let i = 0;
    while (i < fRows.length) {
      const batch: typeof fRows = [];
      let seatsInBatch = 0;
      while (i < fRows.length && batch.length < minRowsPerZone && seatsInBatch + fRows[i]!.count <= MAX_SEATS_PER_ZONE) {
        batch.push(fRows[i]!);
        seatsInBatch += fRows[i]!.count;
        i++;
      }
      // Guarantee progress even if somehow one row > MAX_SEATS_PER_ZONE (impossible because perRow <= 40).
      const fresh = nextZone(zones, floorNum);
      const positions: SeatPosition[] = [];
      let seatIdx = 1;
      batch.forEach((r, localRow) => {
        r.coords.forEach((pt, colIdx) => {
          positions.push({ seat: seatIdx++, row: localRow + 1, column: colIdx + 1, x: pt.x, y: pt.y });
        });
      });
      const firstRowNum = globalRowOffset + 1;
      const lastRowNum = globalRowOffset + batch.length;
      globalRowOffset += batch.length;
      const zoneName = batch.length === 1
        ? `Hàng ${fresh.key}${wantTwoFloors ? ` (Tầng ${floorNum})` : ''}`
        : `Khối ${fresh.key} (Hàng ${firstRowNum}–${lastRowNum}${wantTwoFloors ? ` · T${floorNum}` : ''})`;
      zones.push({
        ...fresh,
        name: zoneName,
        seatCount: positions.length,
        seatLayout: { columns: perRow, seats: positions },
      });
    }
  }

  const floors: HallFloor[] = wantTwoFloors
    ? DEFAULT_TWO_FLOORS.map((f) => ({ ...f }))
    : DEFAULT_SINGLE_FLOOR.map((f) => ({ ...f }));

  const fixtures: HallFixture[] = [];
  let fxSeq = 1;
  const addFx = (type: FixtureType, count: number, place: (idx: number, total: number) => {
    label: string; position: FixturePosition; floor: number; x: number; y: number; rotation: number; width: number;
  }) => {
    const safeCount = Math.max(0, Math.min(20, Math.trunc(count) || 0));
    for (let i = 0; i < safeCount && fixtures.length < 60; i++) {
      const p = place(i, safeCount);
      fixtures.push({
        id: `gen-${type}-${fxSeq++}`,
        type,
        label: p.label,
        position: p.position,
        floor: p.floor,
        note: '',
        x: Math.round(p.x),
        y: Math.round(p.y),
        rotation: Math.round(p.rotation),
        width: Math.round(p.width),
      });
    }
  };

  addFx('backdrop', spec.backdropCount, (i, n) => ({
    label: n === 1 ? 'Backdrop sân khấu' : `Backdrop ${i + 1}`,
    position: 'stage_center',
    floor: 1,
    x: n === 1 ? 500 : 280 + ((440 * i) / (n - 1)),
    y: 34,
    rotation: 0,
    width: n === 1 ? 300 : 180,
  }));

  addFx('led', spec.ledCount, (i, n) => ({
    label: n === 1 ? 'Màn LED chính' : `Màn LED ${i + 1}`,
    position: 'stage_center',
    floor: 1,
    x: n === 1 ? 500 : 260 + ((480 * i) / (n - 1)),
    y: spec.backdropCount > 0 ? 58 : 44,
    rotation: 0,
    width: n === 1 ? 320 : 190,
  }));

  addFx('side_screen', spec.sideScreenCount, (i) => {
    const left = i % 2 === 0;
    const tier = Math.floor(i / 2);
    return {
      label: `${FIXTURE_TYPES.side_screen.label} ${left ? 'trái' : 'phải'}${tier > 0 ? ` ${tier + 1}` : ''}`,
      position: left ? 'stage_left' : 'stage_right',
      floor: 1,
      x: left ? 120 : 880,
      y: 84 + tier * 68,
      rotation: left ? -28 : 28,
      width: 108,
    };
  });

  addFx('podium', spec.podiumCount, (i, n) => ({
    label: n === 1 ? 'Bục phát biểu' : `Bục phát biểu ${i + 1}`,
    position: i % 2 === 0 ? 'stage_right' : 'stage_left',
    floor: 1,
    x: i % 2 === 0 ? 740 : 260,
    y: 96 + Math.floor(i / 2) * 34,
    rotation: 0,
    width: 62,
  }));

  addFx('speaker', spec.speakerCount, (i) => {
    const left = i % 2 === 0;
    const tier = Math.floor(i / 2);
    return {
      label: `Loa ${left ? 'trái' : 'phải'}${tier > 0 ? ` #${tier + 1}` : ''}`,
      position: left ? (tier === 0 ? 'stage_left' : 'wall_left') : (tier === 0 ? 'stage_right' : 'wall_right'),
      floor: 1,
      x: left ? (tier === 0 ? 200 : 62) : (tier === 0 ? 800 : 938),
      y: tier === 0 ? 86 : Math.min(hallHeight - 100, 180 + (tier - 1) * 90),
      rotation: left ? -15 : 15,
      width: 48,
    };
  });

  addFx('standee', spec.standeeCount, (i) => {
    const left = i % 2 === 0;
    const tier = Math.floor(i / 2);
    return {
      label: `Standee ${i + 1}`,
      position: left ? 'wall_left' : 'wall_right',
      floor: 1,
      x: left ? 68 : 932,
      y: Math.min(hallHeight - 50, 210 + tier * 96),
      rotation: 0,
      width: 48,
    };
  });

  addFx('other', spec.otherCount, (i, n) => ({
    label: n === 1 ? 'Thiết bị khác' : `Thiết bị khác ${i + 1}`,
    position: 'hall_back',
    floor: 1,
    x: n === 1 ? 500 : 280 + ((440 * i) / (n - 1)),
    y: hallHeight - 48,
    rotation: 0,
    width: 84,
  }));

  return {
    name: spec.name.trim() || 'Hội trường mới',
    location: spec.location.trim(),
    description: spec.description.trim(),
    zones,
    layoutConfig: {
      architecture: 'generic',
      floors,
      fixtures,
    },
  };
}
