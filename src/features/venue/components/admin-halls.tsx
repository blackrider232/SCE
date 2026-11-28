'use client';

import { useState } from 'react';
import { Badge, Button, DataTable, Icon, IconButton, RowMenu, useDialogs } from '@/components/ui';
import { useCommand } from '@/core/commands';
import type { HallTemplate } from '../contract';
import { formatCount, hallCapacity, normalizeHallLayoutConfig, ZONE_COLORS, ZONE_GROUPS } from '../domain/halls';
import { fixtureSummary } from './hall-schematic';
import { HallTemplateDialog } from './hall-template-dialog';

/** "Hội trường mẫu": the hall catalog, admin only (m4b §1.1, BUG-16). One list renderer (m4b BUG-28). */
export function AdminHalls({ templates, usage }: { templates: ReadonlyArray<HallTemplate>; usage: Readonly<Record<string, number>> }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const [editing, setEditing] = useState<HallTemplate | 'new' | null>(null);
  const seats = templates.reduce((sum, t) => sum + hallCapacity(t.zones), 0);

  const restore = async () => {
    const ok = await dialogs.confirm({
      title: 'Khôi phục hội trường mẫu?',
      text: 'Hai hội trường chuẩn ban hành (Trung tâm Hội nghị Quốc gia (NCC) và Hội trường Tầng 3 UBND Thành phố) trở về cấu trúc vật lý gốc. Các hội trường mẫu tự tạo được giữ nguyên.',
      confirmLabel: 'Khôi phục ngay',
      cancelLabel: 'Hủy',
    });
    if (ok) await run('venue.restoreDefaultHallTemplates', {}, { success: 'Đã khôi phục hội trường mẫu ban hành' });
  };
  const remove = async (t: HallTemplate) => {
    const used = usage[t.id] ?? 0;
    const ok = await dialogs.confirm({
      title: `Xóa hội trường "${t.name}"?`,
      text: used > 0
        ? `${used} sự kiện đang dùng mẫu này và giữ nguyên sơ đồ đã sao chép. Hội trường mẫu sẽ bị xóa khỏi danh sách chọn của hệ thống.`
        : 'Hội trường mẫu này sẽ bị xóa khỏi danh sách chọn của hệ thống.',
      confirmLabel: 'Đồng ý xóa',
      cancelLabel: 'Hủy',
      tone: 'danger',
    });
    if (ok) await run('venue.deleteHallTemplate', { id: t.id, version: t.version }, { success: `Đã xóa hội trường mẫu: ${t.name}` });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-72 text-sm text-ink-2">
          {templates.length} hội trường mẫu, tổng {formatCount(seats)} ghế.{' '}
          <span className="text-ink-muted">Mẫu chỉ lưu sơ đồ vật lý, số tầng và thiết bị; cán bộ sự kiện tự phân chia khu vực đại biểu khi xếp chỗ.</span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" icon="refresh" onClick={() => void restore()}>Khôi phục mặc định</Button>
          <Button icon="plus" onClick={() => setEditing('new')}>Thêm hội trường</Button>
        </div>
      </div>
      <DataTable<HallTemplate>
        rows={templates}
        rowKey={(t) => t.id}
        numbered
        minWidth="52rem"
        empty={{
          icon: 'building', title: 'Chưa có hội trường mẫu', text: 'Khôi phục hai hội trường ban hành (NCC, UBND TP Tầng 3) hoặc thêm hội trường mới.',
          action: <Button variant="secondary" icon="refresh" onClick={() => void restore()}>Khôi phục mặc định</Button>,
        }}
        columns={[
          {
            id: 'name', header: 'Hội trường', sortValue: (t) => t.name, width: 'minmax(0, 1.4fr)', cell: (t) => {
              const cfg = normalizeHallLayoutConfig(t.layoutConfig, t.zones);
              return (
                <span className="block min-w-0 space-y-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-ink">{t.name}</span>
                    {cfg.floors.length > 1 && <Badge tone="purple" icon="layers">{cfg.floors.length} tầng</Badge>}
                  </span>
                  <span className="flex items-center gap-1 text-xs text-ink-muted"><Icon name="map-pin" size={12} />{t.location || 'Chưa cập nhật địa điểm'}</span>
                  <span className="block text-xs text-ink-2">{fixtureSummary(cfg.fixtures)}</span>
                  {t.description && <span className="line-clamp-1 block text-xs text-ink-muted" title={t.description}>{t.description}</span>}
                </span>
              );
            },
          },
          {
            id: 'zones', header: 'Khối ghế vật lý', hideOnMobile: true, width: 'minmax(0, 1.6fr)', cell: (t) => {
              const cfg = normalizeHallLayoutConfig(t.layoutConfig, t.zones);
              const twoFloors = cfg.floors.length > 1;
              const shown = t.zones.length > 6 ? t.zones.slice(0, 6) : t.zones;
              const hiddenCount = t.zones.length - shown.length;
              return (
                <div className="space-y-1">
                  <ul className="space-y-1" aria-label={`Phân khu của ${t.name}`}>
                    {shown.map((z) => (
                      <li key={z.key} className="flex min-w-0 items-center gap-1.5 text-xs text-ink-2">
                        <Badge tone={ZONE_COLORS[z.color].tone} icon={ZONE_GROUPS[z.assignedGroup].icon}>{z.prefix}</Badge>
                        {twoFloors && <span className="shrink-0 font-medium text-ink-muted">T{z.floor ?? 1}</span>}
                        <span className="min-w-0 truncate" title={z.name}>{z.name}</span>
                        <span className="ml-auto shrink-0 tabular-nums text-ink-muted">{z.seatCount}{z.vipZone ? ' · VIP' : ''}</span>
                      </li>
                    ))}
                  </ul>
                  {hiddenCount > 0 && (
                    <span className="block text-xs text-ink-muted">... và {hiddenCount} khu vật lý khác</span>
                  )}
                </div>
              );
            },
          },
          { id: 'capacity', header: 'Sức chứa', align: 'right', width: '7rem', sortValue: (t) => hallCapacity(t.zones), cell: (t) => <span className="tabular-nums">{formatCount(hallCapacity(t.zones))} ghế</span> },
          {
            id: 'usage', header: 'Sự kiện đang dùng', align: 'right', hideOnMobile: true, width: '9rem', sortValue: (t) => usage[t.id] ?? 0,
            cell: (t) => (usage[t.id] ?? 0) > 0 ? <span className="tabular-nums">{usage[t.id]} sự kiện</span> : <span className="text-ink-muted">Chưa dùng</span>,
          },
          {
            id: 'actions', header: 'Thao tác', align: 'right', width: '6rem', cell: (t) => (
              <span className="flex justify-end gap-1">
                <IconButton icon="pencil" label={`Sửa ${t.name}`} onClick={() => setEditing(t)} />
                <RowMenu label={`Thao tác với ${t.name}`} items={[
                  { id: 'delete', label: 'Xóa hội trường mẫu', icon: 'trash', tone: 'danger', disabled: templates.length <= 1, onSelect: () => void remove(t) },
                ]} />
              </span>
            ),
          },
        ]}
      />
      {editing && <HallTemplateDialog template={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
