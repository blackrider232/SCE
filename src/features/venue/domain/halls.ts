// The one hall/zone/seat model (decision 19). Zones define the seat codes; a
// seat exists only as a code of a zone of the event's hall. Pure, shared by the
// seating screen, the commands, live check-in and name cards.

import type { GuestId, SeatCode } from '@/core/brand';
import type { GuestGroup, Tone } from '@/core/vocab';
import type { IconName } from '@/components/ui';
import type {
  EventHall, FixturePosition, FixtureType, HallArchitecture, HallFixture, HallFloor, HallLayoutConfig, HallShape, HallShapeKind, HallZone,
  SeatAssignment, SeatLayout, SeatPosition, ShapeTone, ZoneColor, ZoneOccupancy, ZoneProblem,
} from '../contract';

export const MAX_SEATS_PER_ZONE = 500;
export const MAX_ZONES = 26;
export const MAX_SEATS_PER_ROW = 40;
export const DEFAULT_SEATS_PER_ROW = 8;
/** Prefix of a seat code, ending in '-' (the seat_code check in 0002 needs the dash). */
export const PREFIX_PATTERN = /^[A-Z0-9]{1,4}-$/;
export const SEAT_CODE_PATTERN = /^[A-Z0-9]{1,4}-[0-9]{2,3}$/;

export type ZoneGroup = GuestGroup | 'VIP' | 'all';

/** One seat's change, as the client saw it: the command refuses it when the seat no longer holds `from`. */
export interface SeatChange {
  seatCode: SeatCode;
  from: GuestId | null;
  to: GuestId | null;
}


/** One colour registry for dots, legend chips and seat tiles (m4b BUG-14). Each colour is a kit Tone. */
export const ZONE_COLORS: { readonly [C in ZoneColor]: { label: string; tone: Tone } } = {
  red: { label: 'Đỏ (VIP)', tone: 'red' },
  blue: { label: 'Xanh dương', tone: 'blue' },
  emerald: { label: 'Xanh lục', tone: 'emerald' },
  purple: { label: 'Tím', tone: 'purple' },
  slate: { label: 'Xám đá', tone: 'slate' },
};
export const ZONE_COLOR_VALUES = Object.keys(ZONE_COLORS) as [ZoneColor, ...ZoneColor[]];

/** One label set for a zone's target group, replacing the four legacy maps (m4b BUG-01, BUG-31, §3.5). */
export const ZONE_GROUPS: { readonly [G in ZoneGroup]: { short: string; long: string; icon: IconName } } = {
  VIP: { short: 'Đại biểu VIP', long: 'Đại biểu VIP (Biển tên chữ A để bàn)', icon: 'star' },
  DaiBieuTW: { short: 'Đại biểu Trung ương', long: 'Đại biểu Trung ương (Bộ, Ban, Ngành TW)', icon: 'landmark' },
  DaiBieuTinh: { short: 'Đại biểu Tỉnh, Thành', long: 'Đại biểu Tỉnh, Thành phố trực thuộc TW', icon: 'map' },
  DaiBieuHaNoi: { short: 'Đại biểu Hà Nội', long: 'Đại biểu Thành phố Hà Nội (Sở, Ngành, Xã/Phường)', icon: 'building' },
  QuocTe: { short: 'Ngoại giao & Quốc tế', long: 'Ngoại giao, Đại sứ quán & Quốc tế', icon: 'globe' },
  DoanhNghiep: { short: 'Doanh nghiệp & Nhà đầu tư', long: 'Doanh nghiệp, Hiệp hội & Nhà đầu tư', icon: 'briefcase' },
  ChuyenGia: { short: 'Chuyên gia, Trường & Viện', long: 'Chuyên gia, Trường Đại học & Viện nghiên cứu', icon: 'users' },
  BaoChi: { short: 'Báo chí & Truyền thông', long: 'Phóng viên Báo chí & Truyền hình', icon: 'newspaper' },
  all: { short: 'Chung / Tất cả nhóm', long: 'Hỗn hợp / Không giới hạn nhóm', icon: 'users' },
};
export const ZONE_GROUP_VALUES = Object.keys(ZONE_GROUPS) as [ZoneGroup, ...ZoneGroup[]];

export const GROUP_TONES: { readonly [G in ZoneGroup]: Tone } = {
  VIP: 'red',
  DaiBieuTW: 'blue',
  DaiBieuTinh: 'cyan',
  DaiBieuHaNoi: 'sky',
  QuocTe: 'emerald',
  DoanhNghiep: 'slate',
  ChuyenGia: 'indigo',
  BaoChi: 'purple',
  all: 'slate',
};

export const FIXTURE_TYPES: { readonly [T in FixtureType]: { label: string; short: string; icon: IconName; tone: Tone } } = {
  backdrop: { label: 'Backdrop', short: 'Backdrop', icon: 'layout-template', tone: 'purple' },
  led: { label: 'Màn LED', short: 'Màn LED', icon: 'layout-grid', tone: 'blue' },
  side_screen: { label: 'Màn phụ', short: 'Màn phụ', icon: 'eye', tone: 'emerald' },
  speaker: { label: 'Loa', short: 'Loa', icon: 'volume-2', tone: 'cyan' },
  standee: { label: 'Standee', short: 'Standee', icon: 'flag', tone: 'amber' },
  podium: { label: 'Bục phát biểu', short: 'Bục phát biểu', icon: 'mic', tone: 'rose' },
  other: { label: 'Thiết bị khác', short: 'Thiết bị khác', icon: 'box', tone: 'slate' },
};
export const FIXTURE_TYPE_VALUES = Object.keys(FIXTURE_TYPES) as [FixtureType, ...FixtureType[]];

export const FIXTURE_POSITIONS: { readonly [P in FixturePosition]: { label: string; short: string } } = {
  stage_center: { label: 'Trung tâm sân khấu', short: 'Giữa sân khấu' },
  stage_left: { label: 'Cánh trái sân khấu', short: 'Trái sân khấu' },
  stage_right: { label: 'Cánh phải sân khấu', short: 'Phải sân khấu' },
  wall_left: { label: 'Tường / Lối vào trái', short: 'Tường trái' },
  wall_right: { label: 'Tường / Lối vào phải', short: 'Tường phải' },
  balcony_front: { label: 'Lan can Tầng 2', short: 'Lan can T2' },
  hall_back: { label: 'Cuối hội trường / FOH', short: 'Cuối phòng' },
  foyer: { label: 'Sảnh / Khu tiệc trà', short: 'Sảnh ngoài' },
};
export const FIXTURE_POSITION_VALUES = Object.keys(FIXTURE_POSITIONS) as [FixturePosition, ...FixturePosition[]];

export const SHAPE_KINDS: { readonly [K in HallShapeKind]: { label: string; short: string; icon: IconName } } = {
  rect: { label: 'Hình chữ nhật', short: 'Hình chữ nhật', icon: 'square' },
  circle: { label: 'Hình tròn', short: 'Hình tròn', icon: 'circle' },
  text: { label: 'Text box', short: 'Text box', icon: 'type' },
};
export const SHAPE_KIND_VALUES = Object.keys(SHAPE_KINDS) as [HallShapeKind, ...HallShapeKind[]];

export const SHAPE_TONES: { readonly [T in ShapeTone]: { label: string; tone?: Tone } } = {
  none: { label: 'Trong suốt' },
  slate: { label: 'Xám', tone: 'slate' },
  red: { label: 'Đỏ', tone: 'red' },
  blue: { label: 'Xanh dương', tone: 'blue' },
  emerald: { label: 'Xanh lục', tone: 'emerald' },
  amber: { label: 'Vàng cam', tone: 'amber' },
  purple: { label: 'Tím', tone: 'purple' },
};
export const SHAPE_TONE_VALUES = Object.keys(SHAPE_TONES) as [ShapeTone, ...ShapeTone[]];

/** Builds a new customizable background shape (rect, circle, or text box) at a clean default spot. */
export function createHallShape(kind: HallShapeKind, floor = 1, hallHeight = 600): HallShape {
  const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `sh-${crypto.randomUUID().slice(0, 8)}`
    : `sh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  if (kind === 'circle') {
    return { id, kind, floor, x: 500, y: Math.min(hallHeight - 90, 260), width: 120, height: 120, rotation: 0, text: 'Khu vực', fontSize: 13, tone: 'blue' };
  }
  if (kind === 'text') {
    return { id, kind, floor, x: 500, y: 74, rotation: 0, width: 220, height: 42, text: 'SÂN KHẤU CHÍNH', fontSize: 15, tone: 'none' };
  }
  return { id, kind, floor, x: 500, y: 80, rotation: 0, width: 420, height: 84, text: 'SÂN KHẤU', fontSize: 14, tone: 'slate' };
}

export const DEFAULT_SINGLE_FLOOR: ReadonlyArray<HallFloor> = [{ level: 1, name: 'Tầng 1 (Sàn chính)' }];
export const DEFAULT_TWO_FLOORS: ReadonlyArray<HallFloor> = [
  { level: 1, name: 'Tầng 1 (Sàn chính)' },
  { level: 2, name: 'Tầng 2 (Ban công)' },
];

function defaultFloorName(level: number): string {
  if (level === 1) return 'Tầng 1 (Sàn chính)';
  if (level === 2) return 'Tầng 2 (Ban công)';
  return `Tầng ${level}`;
}

export function normalizeHallLayoutConfig(
  raw: {
    architecture?: HallArchitecture;
    floors?: ReadonlyArray<HallFloor>;
    fixtures?: ReadonlyArray<Omit<HallFixture, 'floor'> & { floor?: number }>;
    shapes?: ReadonlyArray<Omit<HallShape, 'floor'> & { floor?: number }>;
    seatGroups?: Readonly<Record<string, ZoneGroup>>;
  } | undefined,
  zones?: ReadonlyArray<Pick<HallZone, 'floor'>>,
): HallLayoutConfig {
  const byLevel = new Map<number, HallFloor>();
  for (const f of raw?.floors ?? []) {
    const level = Math.max(1, Math.min(4, Math.trunc(f.level)));
    if (!byLevel.has(level)) {
      const name = f.name?.trim() || defaultFloorName(level);
      byLevel.set(level, { level, name });
    }
  }
  if (byLevel.size === 0) {
    for (const f of DEFAULT_SINGLE_FLOOR) byLevel.set(f.level, { ...f });
  }
  const maxZoneFloor = Math.max(1, ...(zones ?? []).map((z) => Math.max(1, Math.min(4, Math.trunc(z.floor ?? 1)))));
  for (let level = 1; level <= maxZoneFloor; level++) {
    if (!byLevel.has(level)) byLevel.set(level, { level, name: defaultFloorName(level) });
  }
  const floors = [...byLevel.values()].sort((a, b) => a.level - b.level);
  const validLevels = new Set(floors.map((f) => f.level));
  const fallbackLevel = floors[0]!.level;
  const fixtures: HallFixture[] = (raw?.fixtures ?? []).map((f) => {
    const level = Math.max(1, Math.min(4, Math.trunc(f.floor ?? 1)));
    return {
      id: f.id,
      type: f.type,
      label: f.label,
      position: f.position,
      floor: validLevels.has(level) ? level : fallbackLevel,
      note: typeof f.note === 'string' ? f.note : '',
      ...(typeof f.x === 'number' && Number.isFinite(f.x) ? { x: f.x } : {}),
      ...(typeof f.y === 'number' && Number.isFinite(f.y) ? { y: f.y } : {}),
      ...(typeof f.rotation === 'number' && Number.isFinite(f.rotation) ? { rotation: f.rotation } : {}),
      ...(typeof f.width === 'number' && Number.isFinite(f.width) ? { width: f.width } : {}),
    };
  });
  const shapes: HallShape[] = (raw?.shapes ?? []).map((s) => {
    const level = Math.max(1, Math.min(4, Math.trunc(s.floor ?? 1)));
    const tone: ShapeTone = s.tone && s.tone in SHAPE_TONES ? s.tone : 'slate';
    return {
      id: s.id,
      kind: s.kind,
      floor: validLevels.has(level) ? level : fallbackLevel,
      x: Number.isFinite(s.x) ? s.x : 500,
      y: Number.isFinite(s.y) ? s.y : 200,
      width: Number.isFinite(s.width) ? Math.max(16, Math.min(1400, s.width)) : 160,
      height: Number.isFinite(s.height) ? Math.max(16, Math.min(1400, s.height)) : 80,
      ...(typeof s.rotation === 'number' && Number.isFinite(s.rotation) ? { rotation: s.rotation } : {}),
      ...(typeof s.text === 'string' && s.text !== '' ? { text: s.text } : {}),
      ...(typeof s.fontSize === 'number' && Number.isFinite(s.fontSize) ? { fontSize: Math.max(8, Math.min(48, s.fontSize)) } : {}),
      tone,
      ...(s.dashed ? { dashed: true } : {}),
    };
  });
  const seatGroups: Record<string, ZoneGroup> = {};
  if (raw?.seatGroups) {
    for (const [seatCode, group] of Object.entries(raw.seatGroups)) {
      if (group && group !== 'all' && group in ZONE_GROUPS) seatGroups[seatCode] = group;
    }
  }
  return {
    architecture: raw?.architecture ?? 'generic',
    floors,
    fixtures,
    ...(shapes.length > 0 ? { shapes } : {}),
    ...(Object.keys(seatGroups).length > 0 ? { seatGroups } : {}),
  };
}

export function suggestedColorForGroup(group: ZoneGroup): ZoneColor {
  if (group === 'VIP') return 'red';
  if (group === 'DaiBieuTW' || group === 'DaiBieuTinh' || group === 'DaiBieuHaNoi') return 'blue';
  if (group === 'QuocTe') return 'emerald';
  if (group === 'ChuyenGia') return 'purple';
  return 'slate';
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const prefixKey = (p: string) => p.trim().toUpperCase();

export function validateZones(zones: ReadonlyArray<HallZone>): ReadonlyArray<ZoneProblem> {
  if (zones.length === 0) return [{ kind: 'empty' }];
  const problems: ZoneProblem[] = [];
  const seen = new Set<string>();
  for (const z of zones) {
    const key = prefixKey(z.prefix);
    if (seen.has(key)) problems.push({ kind: 'duplicate_prefix', prefix: z.prefix });
    seen.add(key);
    if (!Number.isInteger(z.seatCount) || z.seatCount < 1 || z.seatCount > MAX_SEATS_PER_ZONE) problems.push({ kind: 'seat_count', key: z.key });
  }
  return problems;
}

/** Σ seatCount. Capacity is never stored (m4b BUG-11). */
export function hallCapacity(zones: ReadonlyArray<HallZone>): number {
  return zones.reduce((sum, z) => sum + z.seatCount, 0);
}

export function seatCodes(zone: Pick<HallZone, 'prefix' | 'seatCount'>): ReadonlyArray<SeatCode> {
  return Array.from({ length: zone.seatCount }, (_, i) => `${zone.prefix}${pad2(i + 1)}` as SeatCode);
}

export function defaultSeatLayout(seatCount: number, columns = Math.min(DEFAULT_SEATS_PER_ROW, Math.max(1, seatCount))): SeatLayout {
  const safeColumns = Math.max(1, Math.min(MAX_SEATS_PER_ROW, Math.trunc(columns)));
  return {
    columns: safeColumns,
    seats: Array.from({ length: seatCount }, (_, i) => ({ seat: i + 1, row: Math.floor(i / safeColumns) + 1, column: (i % safeColumns) + 1 })),
  };
}

/** Adds positions for new seats and removes positions above the current count while preserving existing seat numbers. */
export function resizeSeatLayout(layout: SeatLayout | undefined, seatCount: number): SeatLayout {
  const columns = layout?.columns ?? Math.min(DEFAULT_SEATS_PER_ROW, Math.max(1, seatCount));
  const safeColumns = Math.max(1, Math.min(MAX_SEATS_PER_ROW, Math.trunc(columns)));
  const seats = (layout?.seats ?? []).filter((position) => position.seat >= 1 && position.seat <= seatCount && position.column <= safeColumns);
  const bySeat = new Map(seats.map((position) => [position.seat, position]));
  const used = new Set(seats.map((position) => `${position.row}:${position.column}`));
  let row = 1;
  let column = 1;
  for (let seat = 1; seat <= seatCount; seat++) {
    if (bySeat.has(seat)) continue;
    while (used.has(`${row}:${column}`)) {
      column++;
      if (column > safeColumns) { row++; column = 1; }
    }
    const position = { seat, row, column };
    bySeat.set(seat, position);
    used.add(`${row}:${column}`);
  }
  return { columns: safeColumns, seats: [...bySeat.values()].sort((a, b) => a.seat - b.seat) };
}

/** Reflows seats in stable code order when an administrator changes the row width. */
export function reflowSeatLayout(seatCount: number, columns: number): SeatLayout {
  return defaultSeatLayout(seatCount, columns);
}

export function moveSeat(layout: SeatLayout, seat: number, row: number, column: number): SeatLayout {
  const source = layout.seats.find((position) => position.seat === seat);
  if (!source || row < 1 || column < 1 || column > layout.columns) return layout;
  const target = layout.seats.find((position) => position.row === row && position.column === column);
  const seats = layout.seats.map((position) => {
    if (position.seat === seat) return { ...position, row, column };
    if (target && position.seat === target.seat) return { ...position, row: source.row, column: source.column };
    return position;
  });
  return { ...layout, seats };
}

export function seatLayoutRows(zone: HallZone, extraRows = 0): ReadonlyArray<ReadonlyArray<SeatPosition | null>> {
  const layout = resizeSeatLayout(zone.seatLayout, zone.seatCount);
  const rowCount = Math.max(1, ...layout.seats.map((position) => position.row)) + extraRows;
  const byCell = new Map(layout.seats.map((position) => [`${position.row}:${position.column}`, position]));
  return Array.from({ length: rowCount }, (_, row) =>
    Array.from({ length: layout.columns }, (_, column) => byCell.get(`${row + 1}:${column + 1}`) ?? null),
  );
}

/** The seat number within its zone, or null when the code is not one of this zone's codes. */
function seatNumber(zone: Pick<HallZone, 'prefix' | 'seatCount'>, code: string): number | null {
  if (!code.startsWith(zone.prefix)) return null;
  const rest = code.slice(zone.prefix.length);
  if (!/^\d{2,3}$/.test(rest)) return null;
  const n = Number(rest);
  return n >= 1 && n <= zone.seatCount && pad2(n) === rest ? n : null;
}

/** The zone a seat belongs to (m4b §3.6 seatZone). Null for a code the hall does not have: an orphan. */
export function zoneOfSeat(hall: Pick<EventHall, 'zones'>, code: SeatCode): HallZone | null {
  return hall.zones.find((z) => seatNumber(z, code) !== null) ?? null;
}

/** Effective delegate group of a seat: per-seat paint takes precedence over the containing zone's assignedGroup. */
export function seatGroupOf(hall: Pick<EventHall, 'zones' | 'layoutConfig'>, code: SeatCode): ZoneGroup {
  const painted = hall.layoutConfig?.seatGroups?.[code];
  if (painted && painted in ZONE_GROUPS) return painted;
  return zoneOfSeat(hall, code)?.assignedGroup ?? 'all';
}

/** VIP seats are seats painted as VIP or belonging to zones flagged vipZone (m4b BUG-32). */
export function isVipSeat(hall: Pick<EventHall, 'zones' | 'layoutConfig'>, code: SeatCode): boolean {
  return seatGroupOf(hall, code) === 'VIP' || (zoneOfSeat(hall, code)?.vipZone ?? false);
}

export function parseSeatCode(raw: unknown): SeatCode | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return SEAT_CODE_PATTERN.test(code) ? (code as SeatCode) : null;
}

/** A VIP zone's seats go to event VIP guests only, by any automatic path (m4b BUG-10, product question 7.3 default). */
export function vipEligible(zone: HallZone, isVip: boolean): boolean {
  return !zone.vipZone || isVip;
}

const firstFreeSeat = (
  hall: Pick<EventHall, 'zones' | 'layoutConfig'>,
  zones: ReadonlyArray<HallZone>,
  taken: ReadonlySet<SeatCode>,
  predicate: (code: SeatCode, zone: HallZone) => boolean,
): SeatCode | null => {
  for (const zone of zones) {
    const free = seatCodes(zone).find((c) => !taken.has(c) && predicate(c, zone));
    if (free) return free;
  }
  return null;
};

/**
 * The seat for a walk-in (decision 10, m5 walk-in, assignSeat 'auto'). Staff pick the zone: `preferredZone` is a zone
 * key, and its first free seat is the answer, a VIP zone included (the caller confirms that for a non-VIP guest with
 * isVipSeat). Without one, the first free seat that is not VIP; a VIP guest falls back to VIP seats when others are full.
 */
export function findFreeSeat(
  hall: Pick<EventHall, 'zones' | 'layoutConfig'>,
  taken: ReadonlySet<SeatCode>,
  isVip: boolean,
  preferredZone?: string,
): SeatCode | null {
  if (preferredZone !== undefined) {
    return firstFreeSeat(hall, hall.zones.filter((z) => z.key === preferredZone), taken, () => true);
  }
  return (
    firstFreeSeat(hall, hall.zones, taken, (c, z) => !z.vipZone && seatGroupOf(hall, c) !== 'VIP')
    ?? (isVip ? firstFreeSeat(hall, hall.zones, taken, () => true) : null)
  );
}

/**
 * The seat the seating screen's "Chưa xếp" shortcut opens with the guest picked (m4b §3.4): VIP seats first for VIP
 * guests, then seats targeting the group, then seats for everyone, then any eligible seat.
 */
export function suggestSeat(
  hall: Pick<EventHall, 'zones' | 'layoutConfig'>,
  taken: ReadonlySet<SeatCode>,
  group: GuestGroup,
  isVip = false,
): SeatCode | null {
  const canUse = (c: SeatCode, z: HallZone) => isVip || (!z.vipZone && seatGroupOf(hall, c) !== 'VIP');
  if (isVip) {
    const vipMatch = firstFreeSeat(hall, hall.zones, taken, (c) => seatGroupOf(hall, c) === 'VIP');
    if (vipMatch) return vipMatch;
  }
  return (
    firstFreeSeat(hall, hall.zones, taken, (c, z) => canUse(c, z) && seatGroupOf(hall, c) === group)
    ?? firstFreeSeat(hall, hall.zones, taken, (c, z) => canUse(c, z) && seatGroupOf(hall, c) === 'all')
    ?? firstFreeSeat(hall, hall.zones, taken, canUse)
  );
}

/** Assignments whose seat the hall does not have (after a shrink, a hall change, or a legacy import). */
export function orphanSeats(hall: Pick<EventHall, 'zones'>, seats: ReadonlyArray<SeatAssignment>): ReadonlyArray<SeatAssignment> {
  return seats.filter((s) => zoneOfSeat(hall, s.seatCode) === null);
}

/** Per zone: seats, assignments in it, and how many of those guests have arrived. Orphans count nowhere (m4b §3.1). */
export function zoneOccupancy(hall: Pick<EventHall, 'zones'>, seats: ReadonlyArray<SeatAssignment>, arrived: ReadonlySet<GuestId>): ReadonlyArray<ZoneOccupancy> {
  const byZone = new Map<string, SeatAssignment[]>();
  for (const s of seats) {
    const zone = zoneOfSeat(hall, s.seatCode);
    if (zone) byZone.set(zone.key, [...(byZone.get(zone.key) ?? []), s]);
  }
  return hall.zones.map((zone) => {
    const inZone = byZone.get(zone.key) ?? [];
    return { zone, seats: zone.seatCount, assigned: inZone.length, arrived: inZone.filter((s) => arrived.has(s.guestId)).length };
  });
}

/**
 * Where each seat goes when the zones change: the same seat number in the zone at the same position, if that zone
 * still has it; otherwise the seat is released (m4b BUG-05, "remap by zone order and index").
 */
export function remapSeats(
  from: ReadonlyArray<HallZone>,
  to: ReadonlyArray<HallZone>,
  seats: ReadonlyArray<SeatAssignment>,
): { kept: ReadonlyArray<SeatAssignment>; released: ReadonlyArray<SeatAssignment> } {
  const kept: SeatAssignment[] = [];
  const released: SeatAssignment[] = [];
  for (const s of seats) {
    const index = from.findIndex((z) => seatNumber(z, s.seatCode) !== null);
    const n = index >= 0 ? seatNumber(from[index]!, s.seatCode) : null;
    const target = index >= 0 ? to[index] : undefined;
    if (n !== null && target && n <= target.seatCount) kept.push({ ...s, seatCode: `${target.prefix}${pad2(n)}` as SeatCode });
    else released.push(s);
  }
  return { kept, released };
}

/** The next zone a hall editor adds: the first letter no zone uses as key or prefix (m4b BUG-04). */
export function nextZone(zones: ReadonlyArray<Pick<HallZone, 'key' | 'prefix'>>, floor = 1): HallZone {
  const used = new Set(zones.flatMap((z) => [z.key.toUpperCase(), prefixKey(z.prefix).replace(/-$/, '')]));
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  let key = letters.find((l) => !used.has(l));
  for (let n = zones.length + 1; !key; n++) if (!used.has(`K${n}`)) key = `K${n}`;
  return { key, name: `Khu ${key}`, prefix: `${key}-`, seatCount: 18, color: 'slate', assignedGroup: 'all', vipZone: false, floor };
}

/** Splits an existing zone into two consecutive zones when an officer partitions delegate groups inside one physical block. */
export function splitZone(zones: ReadonlyArray<HallZone>, index: number): HallZone[] {
  if (index < 0 || index >= zones.length || zones.length >= MAX_ZONES) return [...zones];
  const target = zones[index]!;
  if (target.seatCount < 2) return [...zones];
  const firstCount = Math.ceil(target.seatCount / 2);
  const secondCount = target.seatCount - firstCount;
  const fresh = nextZone(zones, target.floor ?? 1);
  const first: HallZone = { ...target, seatCount: firstCount, seatLayout: resizeSeatLayout(target.seatLayout, firstCount) };
  const secondName = `${target.name} (Phần 2)`.slice(0, 160);
  const second: HallZone = {
    ...target,
    key: fresh.key,
    prefix: fresh.prefix,
    name: secondName,
    seatCount: secondCount,
    seatLayout: resizeSeatLayout(undefined, secondCount),
    floor: target.floor ?? 1,
  };
  return [...zones.slice(0, index), first, second, ...zones.slice(index + 1)];
}

/** Computes evenly centered X coordinates along a rectangular hall width with 0, 1, or 2 aisle gaps. */
export function computeRowSeatCoords(
  count: number,
  width: number,
  y: number,
  aisles: 0 | 1 | 2 = 1,
): Array<{ x: number; y: number }> {
  const safeCount = Math.max(1, Math.trunc(count));
  const pitchX = safeCount > 22 ? 22 : safeCount > 14 ? 26 : 30;
  const seatW = safeCount > 22 ? 18 : safeCount > 14 ? 21 : 24;
  const aisleGap = safeCount > 18 ? 22 : 28;
  const mid1 = aisles === 1 ? Math.ceil(safeCount / 2) : aisles === 2 ? Math.ceil(safeCount / 3) : -1;
  const mid2 = aisles === 2 ? Math.ceil((safeCount * 2) / 3) : -1;

  const gapsBefore = (index: number) => {
    let g = 0;
    if (mid1 > 0 && index >= mid1) g += aisleGap;
    if (mid2 > 0 && index >= mid2) g += aisleGap;
    return g;
  };

  const totalW = (safeCount - 1) * pitchX + seatW + gapsBefore(safeCount - 1);
  const startX = Math.max(56, (width - totalW) / 2);
  return Array.from({ length: safeCount }, (_, i) => ({
    x: Math.round(startX + i * pitchX + gapsBefore(i)),
    y: Math.round(y),
  }));
}

/** Updates free-placed canvas coordinates (x, y) for any matching seat codes. */
export function setSeatCoordinates(
  zones: ReadonlyArray<HallZone>,
  updates: ReadonlyArray<{ code: SeatCode; x: number; y: number }>,
): HallZone[] {
  if (updates.length === 0) return [...zones];
  const byCode = new Map(updates.map((u) => [u.code, { x: Math.round(u.x), y: Math.round(u.y) }]));
  return zones.map((zone) => {
    const codes = seatCodes(zone);
    if (!codes.some((c) => byCode.has(c))) return zone;
    const layout = resizeSeatLayout(zone.seatLayout, zone.seatCount);
    return {
      ...zone,
      seatLayout: {
        ...layout,
        seats: layout.seats.map((pos) => {
          const code = codes[pos.seat - 1];
          const next = code ? byCode.get(code) : undefined;
          return next ? { ...pos, x: next.x, y: next.y } : pos;
        }),
      },
    };
  });
}

/** Appends a single seat at (x, y) on the specified floor while keeping existing coordinates intact. */
export function addSeatAtPoint(
  zones: ReadonlyArray<HallZone>,
  opts: { x: number; y: number; floor: number; preferZoneKey?: string },
): { zones: HallZone[]; addedCode: SeatCode | null } {
  const rx = Math.round(opts.x);
  const ry = Math.round(opts.y);
  let targetIdx = opts.preferZoneKey
    ? zones.findIndex((z) => z.key === opts.preferZoneKey && z.seatCount < MAX_SEATS_PER_ZONE)
    : -1;
  if (targetIdx < 0) {
    for (let i = zones.length - 1; i >= 0; i--) {
      const z = zones[i]!;
      if ((z.floor ?? 1) === opts.floor && z.seatCount < MAX_SEATS_PER_ZONE) {
        targetIdx = i;
        break;
      }
    }
  }
  if (targetIdx >= 0) {
    const target = zones[targetIdx]!;
    const nextCount = target.seatCount + 1;
    const resized = resizeSeatLayout(target.seatLayout, nextCount);
    const updatedLayout: SeatLayout = {
      ...resized,
      seats: resized.seats.map((pos) => (pos.seat === nextCount ? { ...pos, x: rx, y: ry } : pos)),
    };
    const nextZones = zones.map((z, idx) => (idx === targetIdx ? { ...z, seatCount: nextCount, seatLayout: updatedLayout } : z));
    return { zones: nextZones, addedCode: `${target.prefix}${pad2(nextCount)}` as SeatCode };
  }
  if (zones.length >= MAX_ZONES) return { zones: [...zones], addedCode: null };
  const fresh = nextZone(zones, opts.floor);
  const created: HallZone = {
    ...fresh,
    seatCount: 1,
    seatLayout: { columns: DEFAULT_SEATS_PER_ROW, seats: [{ seat: 1, row: 1, column: 1, x: rx, y: ry }] },
  };
  return { zones: [...zones, created], addedCode: `${created.prefix}01` as SeatCode };
}

/** Appends a full horizontal row as a new neutral physical zone at y. */
export function addSeatRowToHall(
  zones: ReadonlyArray<HallZone>,
  opts: { count: number; floor: number; y: number; width: number; aisles?: 0 | 1 | 2 },
): { zones: HallZone[]; addedCodes: SeatCode[] } {
  if (zones.length >= MAX_ZONES) return { zones: [...zones], addedCodes: [] };
  const count = Math.max(1, Math.min(MAX_SEATS_PER_ROW, Math.trunc(opts.count)));
  const fresh = nextZone(zones, opts.floor);
  const coords = computeRowSeatCoords(count, opts.width, opts.y, opts.aisles ?? 1);
  const created: HallZone = {
    ...fresh,
    name: `Hàng ${fresh.key}${opts.floor > 1 ? ` (Tầng ${opts.floor})` : ''}`,
    seatCount: count,
    seatLayout: {
      columns: count,
      seats: coords.map((pt, i) => ({ seat: i + 1, row: 1, column: i + 1, x: pt.x, y: pt.y })),
    },
  };
  return { zones: [...zones, created], addedCodes: [...seatCodes(created)] };
}

/** Removes the specified seat codes, re-indexing surviving seats and preserving their coordinates. Returns null if 0 seats would remain. */
export function removeSeatCodes(zones: ReadonlyArray<HallZone>, codes: ReadonlySet<SeatCode>): HallZone[] | null {
  if (codes.size === 0) return [...zones];
  let totalRemaining = 0;
  const next: HallZone[] = [];
  for (const zone of zones) {
    const zCodes = seatCodes(zone);
    const hasRemoval = zCodes.some((c) => codes.has(c));
    if (!hasRemoval) {
      totalRemaining += zone.seatCount;
      next.push(zone);
      continue;
    }
    const layout = resizeSeatLayout(zone.seatLayout, zone.seatCount);
    const surviving = layout.seats
      .filter((pos) => !codes.has(zCodes[pos.seat - 1]!))
      .sort((a, b) => a.seat - b.seat);
    if (surviving.length === 0) continue;
    totalRemaining += surviving.length;
    next.push({
      ...zone,
      seatCount: surviving.length,
      seatLayout: {
        columns: layout.columns,
        seats: surviving.map((pos, idx) => ({ ...pos, seat: idx + 1 })),
      },
    });
  }
  return totalRemaining > 0 && next.length > 0 ? next : null;
}

/** Aligns selected seats to the same Y or distributes their X positions evenly. */
export function alignSeatCodes(
  zones: ReadonlyArray<HallZone>,
  renderedSeats: ReadonlyArray<{ code: SeatCode; x: number; y: number }>,
  codes: ReadonlySet<SeatCode>,
  mode: 'align-y' | 'distribute-x',
): HallZone[] {
  const picked = renderedSeats.filter((s) => codes.has(s.code));
  if (picked.length < 2) return [...zones];
  if (mode === 'align-y') {
    const avgY = Math.round(picked.reduce((sum, s) => sum + s.y, 0) / picked.length);
    return setSeatCoordinates(zones, picked.map((s) => ({ code: s.code, x: s.x, y: avgY })));
  }
  const sorted = [...picked].sort((a, b) => a.x - b.x || a.y - b.y);
  const minX = sorted[0]!.x;
  const maxX = sorted[sorted.length - 1]!.x;
  const span = maxX - minX;
  const updates = sorted.map((s, i) => ({
    code: s.code,
    x: Math.round(minX + (span * i) / (sorted.length - 1)),
    y: Math.round(s.y),
  }));
  return setSeatCoordinates(zones, updates);
}

const numberFormat = new Intl.NumberFormat('vi-VN');
/** Thousands with '.' (m4b BUG-15: toLocaleString without a locale). */
export const formatCount = (n: number) => numberFormat.format(n);
