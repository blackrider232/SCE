import { describe, expect, it } from 'vitest';
import type { EventId, GuestId, SeatCode } from '@/core/brand';
import type { EventHall, HallZone, SeatAssignment } from '../contract';
import { DEFAULT_HALL_TEMPLATES } from '../domain/default-halls';
import {
  hallCapacity, isVipSeat, nextZone, normalizeHallLayoutConfig, orphanSeats, parseSeatCode, remapSeats, seatCodes,
  seatGroupOf, splitZone, suggestSeat, suggestedColorForGroup, validateZones, zoneOccupancy, zoneOfSeat,
} from '../domain/halls';
import { computeCinemaLayout, detectArchitecture, fixtureCoords } from '../domain/cinema-geometry';
import { findFreeSeat } from '../index';
import { zonesSchema } from '../domain/schemas';

const E = 'e0000000-0000-4000-8000-000000000001' as EventId;
const g = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as GuestId;
const code = (c: string) => c as SeatCode;
const zone = (key: string, seatCount: number, over: Partial<HallZone> = {}): HallZone => ({
  key, name: `Khu ${key}`, prefix: `${key}-`, seatCount, color: 'slate', assignedGroup: 'all', vipZone: false, ...over,
});
const hallOf = (...zones: HallZone[]): EventHall => ({ eventId: E, templateId: null, zones, version: 1 as EventHall['version'] });
const seat = (seatCode: string, guest: number): SeatAssignment => ({ eventId: E, seatCode: code(seatCode), guestId: g(guest) });

const ubnd = hallOf(...DEFAULT_HALL_TEMPLATES.find((t) => t.legacyId === 'hall_ubnd_tang3')!.zones);
const ncc = hallOf(...DEFAULT_HALL_TEMPLATES.find((t) => t.legacyId === 'hall_ncc')!.zones);

describe('capacity and seat codes', () => {
  it('sums the zones of the hall, never a stored total (m4b BUG-11)', () => {
    expect(hallCapacity(ncc.zones)).toBe(1520);
    expect(hallCapacity(ubnd.zones)).toBe(244);
    expect(DEFAULT_HALL_TEMPLATES.map((t) => hallCapacity(t.zones))).toEqual([1520, 244]);
  });

  it('numbers seats prefix + two digits, three past 99', () => {
    expect(seatCodes(zone('A', 3))).toEqual(['A-01', 'A-02', 'A-03']);
    expect(seatCodes(zone('B', 101)).slice(98)).toEqual(['B-99', 'B-100', 'B-101']);
  });

  it('parses seat codes at the boundary and rejects anything else', () => {
    expect(parseSeatCode(' a-07 ')).toBe('A-07');
    for (const bad of ['A07', 'A-7', 'A-1234', 'ABCDE-01', "A-01');alert(1);//", '', 7]) expect(parseSeatCode(bad)).toBeNull();
  });
});

describe('zone validation, splitZone and layoutConfig helpers', () => {
  it('reports an empty hall, a duplicate prefix in any case and a bad seat count', () => {
    expect(validateZones([])).toEqual([{ kind: 'empty' }]);
    expect(validateZones([zone('A', 10), zone('B', 10, { prefix: 'a-' })])).toEqual([{ kind: 'duplicate_prefix', prefix: 'a-' }]);
    expect(validateZones([zone('A', 0), zone('B', 501), zone('C', 2.5), zone('D', 500)])).toEqual([
      { kind: 'seat_count', key: 'A' }, { kind: 'seat_count', key: 'B' }, { kind: 'seat_count', key: 'C' },
    ]);
  });

  it('the shared schema refuses the same and points at the field', () => {
    const r = zonesSchema.safeParse([zone('A', 12), { ...zone('B', 100000), prefix: 'a-' }, { ...zone('C', -3), name: ' ' }]);
    expect(r.success).toBe(false);
    const issues = r.error!.issues.map((i) => [i.path.join('.'), i.message]);
    expect(issues).toContainEqual(['1.prefix', 'Tiền tố bị trùng với khu khác']);
    expect(issues).toContainEqual(['1.seatCount', 'Tối đa 500 ghế mỗi khu']);
    expect(issues).toContainEqual(['2.seatCount', 'Ít nhất 1 ghế']);
    expect(issues).toContainEqual(['2.name', 'Nhập tên khu']);
    expect(zonesSchema.safeParse([{ ...zone('A', 5), prefix: '<b>-' }]).success).toBe(false);
  });

  it('the next zone takes the first letter no zone uses, so remove-then-add cannot duplicate (m4b BUG-04)', () => {
    const afterRemovingA = [zone('B', 5), zone('C', 5)];
    expect(nextZone(afterRemovingA)).toMatchObject({ key: 'A', prefix: 'A-' });
    expect(nextZone([zone('A', 5), zone('C', 5)])).toMatchObject({ key: 'B', prefix: 'B-' });
    const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((k) => zone(k, 1));
    expect(nextZone(all)).toMatchObject({ key: 'K27', prefix: 'K27-' });
  });

  it('splits a zone into two valid zones keeping floor and total seat count', () => {
    const base = [zone('A', 15, { floor: 2 }), zone('B', 10, { floor: 1 })];
    const split = splitZone(base, 0);
    expect(split).toHaveLength(3);
    expect(split[0]).toMatchObject({ key: 'A', prefix: 'A-', seatCount: 8, floor: 2 });
    expect(split[1]).toMatchObject({ key: 'C', prefix: 'C-', seatCount: 7, floor: 2, name: 'Khu A (Phần 2)' });
    expect(hallCapacity(split)).toBe(25);
  });

  it('normalizes floors from zones and clamps fixture floors safely', () => {
    const cfg = normalizeHallLayoutConfig(
      { floors: [{ level: 1, name: 'Sàn chính' }], fixtures: [{ id: 'f1', type: 'standee', label: 'Standee', position: 'foyer', floor: 3 }] },
      [zone('A', 10, { floor: 2 })],
    );
    expect(cfg.floors).toEqual([
      { level: 1, name: 'Sàn chính' },
      { level: 2, name: 'Tầng 2 (Ban công)' },
    ]);
    expect(cfg.fixtures[0]!.floor).toBe(1);
    expect(suggestedColorForGroup('VIP')).toBe('red');
    expect(suggestedColorForGroup('DaiBieuTW')).toBe('blue');
    expect(suggestedColorForGroup('QuocTe')).toBe('emerald');
  });
});

describe('zoneOfSeat, isVipSeat, orphanSeats', () => {
  it('finds the zone of a code that exists and nothing for one that does not', () => {
    expect(zoneOfSeat(ubnd, code('B-20'))?.key).toBe('B');
    expect(zoneOfSeat(ubnd, code('B-21'))).toBeNull();
    expect(zoneOfSeat(ubnd, code('B-00'))).toBeNull();
    expect(zoneOfSeat(ubnd, code('L-22'))?.key).toBe('L');
    expect(zoneOfSeat(ubnd, code('Z-01'))).toBeNull();
    expect(zoneOfSeat(ncc, code('G2-333'))?.key).toBe('G2');
    expect(zoneOfSeat(hallOf(zone('A', 120)), code('A-100'))?.key).toBe('A');
    expect(zoneOfSeat(hallOf(zone('A', 120)), code('A-001'))).toBeNull();
  });

  it('a seat is VIP because its zone is flagged, not because of its prefix (m4b BUG-32)', () => {
    const hall = hallOf(zone('A', 10), zone('V', 4, { vipZone: true }));
    expect(isVipSeat(hall, code('A-07'))).toBe(false);
    expect(isVipSeat(hall, code('V-02'))).toBe(true);
    expect(isVipSeat(ncc, code('T1-01'))).toBe(false);
  });

  it('lists the assignments a smaller or different hall no longer has', () => {
    const seats = [seat('T1-12', 1), seat('T1-162', 2), seat('G2-300', 3)];
    expect(orphanSeats(ncc, seats)).toEqual([]);
    expect(orphanSeats(ubnd, seats).map((s) => s.seatCode)).toEqual(['T1-12', 'T1-162', 'G2-300']);
  });
});

describe('findFreeSeat (live walk-in and assignSeat auto, decision 10)', () => {
  const hall = hallOf(zone('A', 2, { assignedGroup: 'VIP', vipZone: true }), zone('B', 2, { assignedGroup: 'DaiBieuHaNoi' }), zone('C', 2), zone('D', 2, { assignedGroup: 'BaoChi' }));
  const taken = (...codes: string[]) => new Set(codes.map(code));

  it('defaults to the first zone with a free seat that is not a VIP zone, whatever the VIP flag', () => {
    expect(findFreeSeat(hall, taken(), false)).toBe('B-01');
    expect(findFreeSeat(hall, taken(), true)).toBe('B-01');
    expect(findFreeSeat(hall, taken('B-01', 'B-02'), false)).toBe('C-01');
  });

  it('uses a VIP zone by default only for a VIP guest, once every other zone is full', () => {
    const full = taken('B-01', 'B-02', 'C-01', 'C-02', 'D-01', 'D-02');
    expect(findFreeSeat(hall, full, true)).toBe('A-01');
    expect(findFreeSeat(hall, full, false)).toBeNull();
  });

  it("takes the zone staff picked, a VIP zone included, and answers null when that zone is full or unknown", () => {
    expect(findFreeSeat(hall, taken(), false, 'D')).toBe('D-01');
    expect(findFreeSeat(hall, taken(), false, 'A')).toBe('A-01');
    expect(isVipSeat(hall, code('A-01'))).toBe(true);
    expect(findFreeSeat(hall, taken('D-01', 'D-02'), false, 'D')).toBeNull();
    expect(findFreeSeat(hall, taken(), false, 'Q')).toBeNull();
  });

  it('reads the real event zones, not a hard-coded A12/B18/C24 layout (m5 BUG-19)', () => {
    expect(findFreeSeat(ncc, new Set(seatCodes(ncc.zones[0]!)), false)).toBe('G1-01');
    expect(findFreeSeat(ncc, new Set(seatCodes(ncc.zones[0]!).slice(0, 12)), true, 'T1')).toBe('T1-13');
  });
});

describe("suggestSeat (the seating screen's 'Chưa xếp' shortcut, m4b §3.4)", () => {
  it('takes the VIP zone first for VIPs, then the group zone, then a zone for everyone, then any zone, in hall order', () => {
    const hall = hallOf(zone('A', 2, { assignedGroup: 'VIP', vipZone: true }), zone('B', 2, { assignedGroup: 'DaiBieuHaNoi' }), zone('C', 2), zone('D', 2, { assignedGroup: 'BaoChi' }));
    expect(suggestSeat(hall, new Set(), 'DaiBieuHaNoi')).toBe('B-01');
    expect(suggestSeat(hall, new Set([code('B-01'), code('B-02')]), 'DaiBieuHaNoi')).toBe('C-01');
    expect(suggestSeat(hall, new Set([code('B-01'), code('B-02'), code('C-01'), code('C-02')]), 'DaiBieuHaNoi')).toBe('D-01');
    expect(suggestSeat(hall, new Set(), 'QuocTe')).toBe('C-01');
    expect(suggestSeat(hall, new Set(), 'DoanhNghiep', true)).toBe('A-01');
  });

  it('never puts a non-VIP guest in a VIP zone, and answers null when nothing fits', () => {
    const hall = hallOf(zone('A', 2, { assignedGroup: 'VIP', vipZone: true }), zone('B', 1));
    expect(suggestSeat(hall, new Set([code('B-01')]), 'DoanhNghiep')).toBeNull();
    expect(suggestSeat(hall, new Set([code('A-01'), code('A-02')]), 'DaiBieuTW', true)).toBe('B-01');
    expect(suggestSeat(hall, new Set([code('A-01'), code('A-02'), code('B-01')]), 'DaiBieuTW', true)).toBeNull();
  });

  it('reads the real event zones configured by officers (m5 BUG-19)', () => {
    const zonedNcc = hallOf(
      zone('T1', 20, { assignedGroup: 'VIP', vipZone: true }),
      zone('G1', 20, { assignedGroup: 'DoanhNghiep' }),
    );
    const taken = new Set(seatCodes(zonedNcc.zones[0]!).slice(0, 12));
    expect(suggestSeat(zonedNcc, taken, 'DaiBieuTW', true)).toBe('T1-13');
    expect(suggestSeat(zonedNcc, new Set(), 'DoanhNghiep')).toBe('G1-01');
  });
});

describe('zoneOccupancy (consumed by the live hall monitor)', () => {
  it('counts seats, assignments and arrivals per zone, and orphans nowhere', () => {
    const seats = [seat('A-01', 1), seat('A-02', 2), seat('B-05', 3), seat('Z-01', 4)];
    const occ = zoneOccupancy(ubnd, seats, new Set([g(2), g(3), g(4)]));
    expect(occ.slice(0, 3).map((o) => [o.zone.key, o.seats, o.assigned, o.arrived])).toEqual([['A', 18, 2, 1], ['B', 20, 1, 1], ['C', 20, 0, 0]]);
  });
});

describe('remapSeats on a hall or zone change (m4b BUG-05)', () => {
  it('keeps the seat number in the zone at the same position and releases what does not fit', () => {
    const small = hallOf(zone('A', 12), zone('B', 15));
    const { kept, released } = remapSeats(ncc.zones, small.zones, [seat('T1-15', 1), seat('T1-03', 2), seat('G1-10', 3), seat('G2-01', 4), seat('X-01', 5)]);
    expect(kept.map((s) => [s.guestId, s.seatCode])).toEqual([[g(2), 'A-03'], [g(3), 'B-10']]);
    expect(released.map((s) => s.guestId)).toEqual([g(1), g(4), g(5)]);
  });
});

describe('cinema geometry & per-seat group paint', () => {
  it('computes all 244 seats for UBND Tang 3 (2 floors) and 1520 seats for NCC (parallel blocks)', () => {
    const ubndTemplate = DEFAULT_HALL_TEMPLATES.find((t) => t.legacyId === 'hall_ubnd_tang3')!;
    const nccTemplate = DEFAULT_HALL_TEMPLATES.find((t) => t.legacyId === 'hall_ncc')!;
    const ubndCinema = computeCinemaLayout({ zones: ubndTemplate.zones, layoutConfig: ubndTemplate.layoutConfig });
    const nccCinema = computeCinemaLayout({ zones: nccTemplate.zones, layoutConfig: nccTemplate.layoutConfig });
    expect(detectArchitecture(ubndTemplate)).toBe('ubnd');
    expect(detectArchitecture(nccTemplate)).toBe('ncc');
    expect(ubndCinema.seats).toHaveLength(244);
    expect(ubndCinema.rows).toHaveLength(12);
    expect(ubndCinema.seats.filter((s) => s.floor === 2)).toHaveLength(66);
    expect(nccCinema.seats).toHaveLength(1520);
    expect(nccCinema.blocks).toHaveLength(8);
    expect(fixtureCoords(ubndTemplate.layoutConfig.fixtures[0]!, ubndCinema).x).toBe(500);
  });

  it('respects per-seat painted groups and VIP status over neutral template zones', () => {
    const paintedHall: EventHall = {
      ...ubnd,
      layoutConfig: {
        architecture: 'ubnd',
        floors: [{ level: 1, name: 'Tầng 1' }, { level: 2, name: 'Tầng 2' }],
        fixtures: [],
        seatGroups: { 'A-01': 'VIP', 'B-02': 'DaiBieuTW' },
      },
    };
    expect(seatGroupOf(paintedHall, code('A-01'))).toBe('VIP');
    expect(isVipSeat(paintedHall, code('A-01'))).toBe(true);
    expect(isVipSeat(paintedHall, code('A-02'))).toBe(false);
    expect(seatGroupOf(paintedHall, code('B-02'))).toBe('DaiBieuTW');
    expect(suggestSeat(paintedHall, new Set(), 'DaiBieuTW', false)).toBe('B-02');
    expect(suggestSeat(paintedHall, new Set(), 'DaiBieuTW', true)).toBe('A-01');
  });
});
