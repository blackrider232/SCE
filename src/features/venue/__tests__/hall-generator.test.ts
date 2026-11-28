import { describe, expect, it } from 'vitest';
import type { SeatCode } from '@/core/brand';
import { computeCinemaLayout } from '../domain/cinema-geometry';
import { DEFAULT_GENERATOR_SPEC, generateHallDraft } from '../domain/hall-generator';
import {
  addSeatAtPoint, addSeatRowToHall, alignSeatCodes, createHallShape, hallCapacity,
  normalizeHallLayoutConfig, removeSeatCodes, setSeatCoordinates,
} from '../domain/halls';
import { hallTemplateDraftSchema, zonesSchema } from '../domain/schemas';

describe('rectangular hall quick generator', () => {
  it('generates a valid 1-floor rectangular cinema draft with all requested fixtures', () => {
    const draft = generateHallDraft({
      ...DEFAULT_GENERATOR_SPEC,
      name: 'Hội trường 120 chỗ',
      location: 'Số 10 Lê Lai, Hoàn Kiếm',
      floors: 1,
      seatCount: 120,
      seatsPerRow: 12,
      aisles: 1,
      ledCount: 1,
      sideScreenCount: 2,
      backdropCount: 1,
      speakerCount: 4,
      standeeCount: 3,
      podiumCount: 1,
      otherCount: 2,
    });

    const parsed = hallTemplateDraftSchema.parse(draft);
    expect(hallCapacity(parsed.zones)).toBe(120);
    expect(parsed.layoutConfig?.floors).toHaveLength(1);
    const byType = (type: string) => parsed.layoutConfig?.fixtures.filter((f) => f.type === type) ?? [];
    expect(byType('led')).toHaveLength(1);
    expect(byType('side_screen')).toHaveLength(2);
    expect(byType('backdrop')).toHaveLength(1);
    expect(byType('speaker')).toHaveLength(4);
    expect(byType('standee')).toHaveLength(3);
    expect(byType('podium')).toHaveLength(1);
    expect(byType('other')).toHaveLength(2);

    const seats = parsed.zones.flatMap((z) => z.seatLayout?.seats ?? []);
    expect(seats).toHaveLength(120);
    expect(seats.every((s) => typeof s.x === 'number' && typeof s.y === 'number')).toBe(true);
  });

  it('splits seats across 2 floors cleanly when floors === 2', () => {
    const draft = generateHallDraft({
      ...DEFAULT_GENERATOR_SPEC,
      name: 'Hội trường 2 tầng',
      floors: 2,
      seatCount: 200,
      seatsPerRow: 20,
    });
    const parsed = hallTemplateDraftSchema.parse(draft);
    expect(hallCapacity(parsed.zones)).toBe(200);
    expect(parsed.layoutConfig?.floors).toHaveLength(2);
    expect(parsed.zones.some((z) => z.floor === 1)).toBe(true);
    expect(parsed.zones.some((z) => z.floor === 2)).toBe(true);
  });

  it('handles large halls (>500 seats) within MAX_ZONES=26 and MAX_SEATS_PER_ZONE=500 limits', () => {
    const draft = generateHallDraft({
      ...DEFAULT_GENERATOR_SPEC,
      name: 'Hội trường lớn 900 chỗ',
      floors: 2,
      seatCount: 900,
      seatsPerRow: 20,
      aisles: 2,
    });
    const parsed = hallTemplateDraftSchema.parse(draft);
    expect(hallCapacity(parsed.zones)).toBe(900);
    expect(parsed.zones.length).toBeLessThanOrEqual(26);
    expect(parsed.zones.every((z) => z.seatCount <= 500)).toBe(true);
  });
});

describe('studio free-canvas seat manipulation helpers', () => {
  it('adds single seat, adds full row, moves, aligns, and removes seats with valid schema invariants', () => {
    const base = generateHallDraft({
      ...DEFAULT_GENERATOR_SPEC,
      name: 'Phòng họp',
      seatCount: 6,
      seatsPerRow: 6,
    });

    const single = addSeatAtPoint(base.zones, { x: 420, y: 310, floor: 1 });
    expect(single.addedCode).toBe('A-07');
    expect(hallCapacity(single.zones)).toBe(7);
    expect(() => zonesSchema.parse(single.zones)).not.toThrow();

    const withRow = addSeatRowToHall(single.zones, { count: 4, floor: 1, y: 350, width: 1000, aisles: 1 });
    expect(withRow.addedCodes).toEqual(['B-01', 'B-02', 'B-03', 'B-04']);
    expect(hallCapacity(withRow.zones)).toBe(11);
    expect(() => zonesSchema.parse(withRow.zones)).not.toThrow();

    const moved = setSeatCoordinates(withRow.zones, [
      { code: 'A-01' as SeatCode, x: 180, y: 200 },
      { code: 'A-07' as SeatCode, x: 480, y: 240 },
    ]);
    const cinema = computeCinemaLayout({ zones: moved, layoutConfig: base.layoutConfig });
    const a1 = cinema.seats.find((s) => s.code === 'A-01');
    const a7 = cinema.seats.find((s) => s.code === 'A-07');
    expect(a1?.x).toBe(180);
    expect(a1?.y).toBe(200);
    expect(a7?.x).toBe(480);
    expect(a7?.y).toBe(240);

    const aligned = alignSeatCodes(
      moved,
      cinema.seats,
      new Set(['A-01' as SeatCode, 'A-07' as SeatCode]),
      'align-y',
    );
    const alignedCinema = computeCinemaLayout({ zones: aligned, layoutConfig: base.layoutConfig });
    expect(alignedCinema.seats.find((s) => s.code === 'A-01')?.y).toBe(220);
    expect(alignedCinema.seats.find((s) => s.code === 'A-07')?.y).toBe(220);

    const removed = removeSeatCodes(aligned, new Set(['B-01', 'B-02', 'B-03', 'B-04'] as SeatCode[]));
    expect(removed).not.toBeNull();
    expect(hallCapacity(removed!)).toBe(7);
    expect(() => zonesSchema.parse(removed!)).not.toThrow();
  });

  it('validates and normalizes customizable background shapes (rect, circle, text box)', () => {
    const base = generateHallDraft({
      ...DEFAULT_GENERATOR_SPEC,
      name: 'Hội trường nền trắng tùy biến',
      seatCount: 12,
      seatsPerRow: 6,
    });
    const rect = { ...createHallShape('rect', 1, 500), text: 'Khu vực Chủ tọa', tone: 'red' as const, dashed: true };
    const circle = { ...createHallShape('circle', 1, 500), text: 'Bàn tròn VIP', tone: 'blue' as const, rotation: 45 };
    const textBox = { ...createHallShape('text', 1, 500), text: 'LỐI VÀO CHÍNH', fontSize: 18, tone: 'none' as const };

    const parsed = hallTemplateDraftSchema.parse({
      ...base,
      layoutConfig: {
        ...base.layoutConfig,
        shapes: [rect, circle, textBox],
      },
    });

    expect(parsed.layoutConfig?.shapes).toHaveLength(3);
    expect(parsed.layoutConfig?.shapes?.[0]).toMatchObject({ kind: 'rect', text: 'Khu vực Chủ tọa', tone: 'red', dashed: true });
    expect(parsed.layoutConfig?.shapes?.[1]).toMatchObject({ kind: 'circle', text: 'Bàn tròn VIP', tone: 'blue', rotation: 45 });
    expect(parsed.layoutConfig?.shapes?.[2]).toMatchObject({ kind: 'text', text: 'LỐI VÀO CHÍNH', fontSize: 18, tone: 'none' });

    const withoutShapes = normalizeHallLayoutConfig({ fixtures: [] });
    expect(withoutShapes.shapes).toBeUndefined();
  });
});
