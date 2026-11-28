'use client';

import { useState } from 'react';
import { Badge, Button, DataTable, Icon, IconButton, RowMenu, useDialogs } from '@/components/ui';
import { useCommand } from '@/core/commands';
import type { HallTemplate } from '../contract';
import { formatCount, hallCapacity, ZONE_COLORS, ZONE_GROUPS } from '../domain/halls';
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
      text: 'Ba hội trường mẫu ban hành (NCC, Hội trường tầng 3 UBND Thành phố, Tầng 2 SCE) trở về nội dung gốc. Các hội trường mẫu tự tạo được giữ nguyên.',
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
          <span className="text-ink-muted">Sự kiện sao chép phân khu khi chọn hội trường; sửa mẫu không đổi sơ đồ của sự kiện đã chọn.</span>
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
          icon: 'building', title: 'Chưa có hội trường mẫu', text: 'Khôi phục ba hội trường ban hành hoặc thêm hội trường mới.',
          action: <Button variant="secondary" icon="refresh" onClick={() => void restore()}>Khôi phục mặc định</Button>,
        }}
        columns={[
          {
            id: 'name', header: 'Hội trường', sortValue: (t) => t.name, width: 'minmax(0, 1.4fr)', cell: (t) => (
              <span className="block min-w-0 space-y-0.5">
                <span className="block font-semibold text-ink">{t.name}</span>
                <span className="flex items-center gap-1 text-xs text-ink-muted"><Icon name="map-pin" size={12} />{t.location || 'Chưa cập nhật địa điểm'}</span>
                {t.description && <span className="line-clamp-1 block text-xs text-ink-muted" title={t.description}>{t.description}</span>}
              </span>
            ),
          },
          {
            id: 'zones', header: 'Phân khu', hideOnMobile: true, width: 'minmax(0, 1.6fr)', cell: (t) => (
              <ul className="space-y-1" aria-label={`Phân khu của ${t.name}`}>
                {t.zones.map((z) => (
                  <li key={z.key} className="flex min-w-0 items-center gap-1.5 text-xs text-ink-2">
                    <Badge tone={ZONE_COLORS[z.color].tone} icon={ZONE_GROUPS[z.assignedGroup].icon}>{z.prefix}</Badge>
                    <span className="min-w-0 truncate" title={z.name}>{z.name}</span>
                    <span className="ml-auto shrink-0 tabular-nums text-ink-muted">{z.seatCount}{z.vipZone ? ' · VIP' : ''}</span>
                  </li>
                ))}
              </ul>
            ),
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
