// Copy fixes the typed SCE template makes on purpose over the legacy generator's text: sentence case for the group
// names and "hằng ngày" for "hàng ngày" (docs/rewrite/ui-rules.md 18, L6). The generator writes them into
// standard-templates.ts and standard-templates.test.ts applies them to the legacy output before comparing, so every
// other field still has to match the legacy generator exactly.

import type { LegacyGroup } from './legacy-generator';

const EXACT: ReadonlyArray<[string, string]> = [
  ['Nhóm 1: Khách mời & Lễ tân', 'Nhóm 2: Khách mời và lễ tân'],
  ['Nhóm 2: Biển tên, Thẻ & Chỗ ngồi', 'Nhóm 3: Biển tên, thẻ và chỗ ngồi'],
  ['Nhóm 3: Nội dung, Tham luận, MOU, MC & Kịch bản', 'Nhóm 4: Nội dung, tham luận, MOU, MC và kịch bản'],
  ['Nhóm 4: Địa điểm & Kỹ thuật', 'Nhóm 5: Địa điểm và kỹ thuật'],
  ['Nhóm 5: Truyền thông & Báo chí', 'Nhóm 6: Truyền thông và báo chí'],
  ['Nhóm 6: Chế Độ Báo Cáo', 'Nhóm 7: Chế độ báo cáo'],
  ['Giai đoạn II: Công Tác Hậu Cần Trong & Sau Ngày Tổ Chức Sự Kiện', 'Giai đoạn II: Công tác hậu cần trong và sau ngày tổ chức sự kiện'],
  ['Giai đoạn II: Công Tác Hậu Cần Trong & Sau Ngày Tổ Chức Hội Chợ', 'Giai đoạn II: Công tác hậu cần trong và sau ngày tổ chức hội chợ'],
];

export function fixCopy(text: string): string {
  const exact = EXACT.find(([from]) => from === text);
  return (exact ? exact[1] : text)
    .replaceAll('hàng ngày', 'hằng ngày')
    .replace(/\(Nhóm ([1-5])\)/g, (_m, n) => `(Nhóm ${Number(n) + 1})`);
}

/** The legacy groups with the copy fixes applied to every text a user reads. */
export function fixLegacyCopy(groups: ReadonlyArray<LegacyGroup>): LegacyGroup[] {
  return groups.map((g) => ({
    ...g,
    name: fixCopy(g.name),
    note: fixCopy(g.note),
    steps: g.steps.map((s) => ({
      ...s,
      name: fixCopy(s.name),
      requirement: fixCopy(s.requirement),
      subTasks: s.subTasks.map((t) => ({ ...t, name: fixCopy(t.name) })),
    })),
  }));
}
