// The issued hall catalog (legacy DEFAULT_HALL_TEMPLATES, m4b §2 seed table).
// Reference data, not demo data: migrations seed these rows, and
// "Khôi phục mặc định" upserts them by id. The migrations are generated from this
// table (__tests__/generate-hall-seed.ts) and a test fails when they drift.
// Note: Default templates store physical geometry, floors and fixtures only;
// delegate group zoning is configured per event by event staff.

import type { HallLayoutConfig, HallZone, SeatLayout, SeatPosition } from '../contract';
import { DEFAULT_SINGLE_FLOOR, DEFAULT_TWO_FLOORS } from './halls';

export interface DefaultHall {
  /** Legacy id; the row id is the uuid v5 the legacy importer derives from it, so both converge. */
  legacyId: 'hall_ncc' | 'hall_ubnd_tang3';
  name: string;
  location: string;
  description: string;
  zones: ReadonlyArray<HallZone>;
  layoutConfig: HallLayoutConfig;
}

const range = (start: number, end: number): number[] =>
  Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);

function layoutFromRows(columns: number, rows: ReadonlyArray<ReadonlyArray<number>>): SeatLayout {
  const seats: SeatPosition[] = [];
  let seat = 1;
  rows.forEach((cols, rowIndex) => {
    cols.forEach((column) => {
      seats.push({ seat: seat++, row: rowIndex + 1, column });
    });
  });
  return { columns, seats };
}

function physicalZone(
  key: string,
  name: string,
  columns: number,
  rows: ReadonlyArray<ReadonlyArray<number>>,
  floor = 1,
): HallZone {
  const seatLayout = layoutFromRows(columns, rows);
  return {
    key,
    name,
    prefix: `${key}-`,
    seatCount: seatLayout.seats.length,
    color: 'slate',
    assignedGroup: 'all',
    vipZone: false,
    floor,
    seatLayout,
  };
}

export const DEFAULT_HALL_TEMPLATES: ReadonlyArray<DefaultHall> = [
  {
    legacyId: 'hall_ncc',
    name: 'Trung tâm Hội nghị Quốc gia (NCC)',
    location: 'Số 57 Phạm Hùng, phường Từ Liêm, thành phố Hà Nội',
    description:
      'Hội trường lớn Trung tâm Hội nghị Quốc gia (Phòng họp chính), gồm Khối Trước (hàng C–J) và Khối Sau (hàng K–BB) chia 3 cánh Trái – Giữa – Phải cùng khu kỹ thuật FOH.',
    layoutConfig: {
      architecture: 'ncc',
      floors: [...DEFAULT_SINGLE_FLOOR],
      fixtures: [
        { id: 'ncc-led-main', type: 'led', label: 'Màn LED / Backdrop sân khấu chính', position: 'stage_center', floor: 1, note: 'Trung tâm sân khấu', x: 600, y: 40, rotation: 0, width: 360 },
        { id: 'ncc-screen-left', type: 'side_screen', label: 'Màn phụ cánh trái', position: 'stage_left', floor: 1, note: '', x: 185, y: 68, rotation: -18, width: 120 },
        { id: 'ncc-screen-right', type: 'side_screen', label: 'Màn phụ cánh phải', position: 'stage_right', floor: 1, note: '', x: 1015, y: 68, rotation: 18, width: 120 },
        { id: 'ncc-standee-left', type: 'standee', label: 'Standee lối vào hành lang Tầng 2 (Trái)', position: 'wall_left', floor: 1, note: '', x: 64, y: 292, rotation: 0, width: 42 },
        { id: 'ncc-standee-right', type: 'standee', label: 'Standee lối vào hành lang Tầng 2 (Phải)', position: 'wall_right', floor: 1, note: '', x: 1136, y: 292, rotation: 0, width: 42 },
      ],
    },
    zones: [
      physicalZone('T1', 'Khối Trước – Cánh Trái (Hàng C–J)', 24, [
        range(3, 24), range(3, 24), range(2, 24), range(2, 24), range(1, 24), range(1, 24), range(1, 24),
      ]),
      physicalZone('G1', 'Khối Trước – Khu Giữa (Hàng C–J)', 17, [
        range(2, 15), range(2, 16), range(2, 16), range(2, 17), range(2, 17), range(2, 17), range(1, 17),
      ]),
      physicalZone('P1', 'Khối Trước – Cánh Phải (Hàng C–J)', 24, [
        range(1, 22), range(1, 22), range(1, 23), range(1, 23), range(1, 24), range(1, 24), range(1, 24),
      ]),
      physicalZone('T2N', 'Khối Sau – Cánh Trái Ngoài (Hàng L–BB)', 7, [
        ...Array.from({ length: 11 }, () => range(1, 6)),
        ...Array.from({ length: 5 }, () => range(1, 7)),
      ]),
      physicalZone('T2T', 'Khối Sau – Cánh Trái Trong (Hàng K–BB)', 21, [
        range(12, 19), range(9, 21), range(9, 21),
        range(8, 21), range(8, 21), range(8, 21),
        range(7, 21), range(7, 21),
        range(6, 21), range(6, 21), range(6, 21),
        range(3, 21), range(2, 21), range(2, 21),
        range(1, 21), range(1, 21), range(1, 21),
      ]),
      physicalZone('G2', 'Khối Sau – Khu Giữa (Hàng K–BB)', 23, [
        range(5, 18), range(4, 20), range(4, 20),
        range(3, 20), range(3, 20),
        range(3, 21), range(3, 21), range(3, 21),
        range(2, 21), range(2, 21),
        range(2, 22), range(2, 22), range(2, 22),
        range(1, 22), range(1, 22), range(1, 22),
        range(1, 23),
      ]),
      physicalZone('P2T', 'Khối Sau – Cánh Phải Trong (Hàng K–BB)', 21, [
        range(3, 10), range(1, 13), range(1, 13),
        range(1, 14), range(1, 14), range(1, 14),
        range(1, 15), range(1, 15),
        range(1, 16), range(1, 16), range(1, 16),
        range(1, 19), range(1, 20), range(1, 20),
        range(1, 21), range(1, 21), range(1, 21),
      ]),
      physicalZone('P2N', 'Khối Sau – Cánh Phải Ngoài (Hàng L–BB)', 7, [
        ...Array.from({ length: 11 }, () => range(2, 7)),
        ...Array.from({ length: 5 }, () => range(1, 7)),
      ]),
    ],
  },
  {
    legacyId: 'hall_ubnd_tang3',
    name: 'Hội trường Tầng 3 UBND Thành phố',
    location: 'Số 12 Lê Lai, phường Hoàn Kiếm, thành phố Hà Nội',
    description:
      'Hội trường giao ban và hội nghị UBND Thành phố Hà Nội gồm 2 tầng: Tầng 1 (Khu A–I, 3 dãy bàn) và Tầng 2 Ban công (Khu J–L), bố trí màn LED, màn phụ và standee.',
    layoutConfig: {
      architecture: 'ubnd',
      floors: [...DEFAULT_TWO_FLOORS],
      fixtures: [
        { id: 'ubnd-led-main', type: 'led', label: 'Màn LED chính (sau bàn Chủ tọa)', position: 'stage_center', floor: 1, note: '', x: 500, y: 46, rotation: 0, width: 340 },
        { id: 'ubnd-screen-left', type: 'side_screen', label: 'Màn phụ cánh trái', position: 'stage_left', floor: 1, note: '', x: 122, y: 92, rotation: -43, width: 112 },
        { id: 'ubnd-screen-right', type: 'side_screen', label: 'Màn phụ cánh phải', position: 'stage_right', floor: 1, note: '', x: 878, y: 92, rotation: 43, width: 112 },
        { id: 'ubnd-standee-stage-l', type: 'standee', label: 'Standee góc trái sân khấu', position: 'stage_left', floor: 1, note: '', x: 205, y: 92, rotation: 0, width: 44 },
        { id: 'ubnd-standee-stage-r', type: 'standee', label: 'Standee góc phải sân khấu', position: 'stage_right', floor: 1, note: '', x: 795, y: 92, rotation: 0, width: 44 },
        { id: 'ubnd-standee-wall-l', type: 'standee', label: 'Standee dọc tường trái', position: 'wall_left', floor: 1, note: '2 vị trí', x: 92, y: 340, rotation: 0, width: 44 },
        { id: 'ubnd-standee-wall-r', type: 'standee', label: 'Standee dọc tường phải', position: 'wall_right', floor: 1, note: '2 vị trí', x: 908, y: 340, rotation: 0, width: 44 },
        { id: 'ubnd-screen-balcony', type: 'side_screen', label: 'Màn phụ lan can Tầng 2', position: 'balcony_front', floor: 2, note: 'Màn nhắc bài hướng sân khấu', x: 500, y: 506, rotation: 0, width: 136 },
        { id: 'ubnd-standee-foyer', type: 'standee', label: 'Standee khu vực Tiệc trà / Sảnh', position: 'foyer', floor: 1, note: '4 vị trí', x: 500, y: 742, rotation: 0, width: 120 },
      ],
    },
    zones: [
      physicalZone('A', 'Khu A (Hàng 1 – Tầng 1)', 22, [[...range(1, 6), 8, 9, 11, 12, 14, 15, ...range(17, 22)]], 1),
      ...(['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'] as const).map((key, idx) =>
        physicalZone(key, `Khu ${key} (Hàng ${idx + 2} – Tầng 1)`, 22, [[...range(1, 6), ...range(8, 15), ...range(17, 22)]], 1),
      ),
      ...(['J', 'K', 'L'] as const).map((key, idx) =>
        physicalZone(key, `Khu ${key} (Hàng ${idx + 1} – Tầng 2)`, 22, [range(1, 22)], 2),
      ),
    ],
  },
];
