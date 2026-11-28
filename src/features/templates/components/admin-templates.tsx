'use client';

import { useMemo, useState } from 'react';
import { Button, DataTable, FilterBar, MenuButton, RowMenu, StatusBadge, Tabs, useDialogs, useToast, type Column } from '@/components/ui';
import { useCommand } from '@/core/commands';
import type { TemplateId, Uuid } from '@/core/brand';
import type { DocumentTemplate } from '../contract';
import { catalogCounts, filterTemplates } from '../domain/catalog';
import { templateHref } from '../domain/key-mapping';
import { LEVEL_TERM, NO_CODE_LABEL, TEMPLATE_KINDS, TEMPLATE_LEVELS, TEMPLATE_LEVEL_VALUES, TEMPLATE_ORIGINS } from '../domain/levels';
import { downloadCatalogExcel } from './studio-exports';
import { TemplateEditor, type EditorTarget } from './template-editor';

export interface AdminTemplatesProps {
  templates: ReadonlyArray<DocumentTemplate>;
  /** ?edit=<id>: open that template's editor straight away (the "Sửa mẫu" button on the library). */
  editId?: string;
}

type CustomId = Uuid<'Template'> & TemplateId;
type Origin = DocumentTemplate['origin'];
const ORIGIN_VALUES: ReadonlyArray<Origin> = ['builtin', 'override', 'custom'];

/**
 * Screen B: every template with its status, and the actions only a quản trị viên has. The level tabs carry the
 * counts (computed from the list, m3 B26); the status filter splits built-in, edited and custom templates.
 */
export function AdminTemplates({ templates, editId }: AdminTemplatesProps) {
  const run = useCommand();
  const dialogs = useDialogs();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState('all');
  const [origin, setOrigin] = useState('all');
  const visibleCatalog = useMemo(() => templates.filter((t) => t.id !== 'form_truc_gianhang'), [templates]);
  const [target, setTarget] = useState<EditorTarget | null>(() => {
    const t = editId ? visibleCatalog.find((x) => x.id === editId) : undefined;
    return t ? { kind: 'edit', template: t } : null;
  });
  const counts = useMemo(() => catalogCounts(visibleCatalog), [visibleCatalog]);
  const rows = useMemo(
    () => filterTemplates(visibleCatalog, { level: level === 'all' ? 'all' : (level as DocumentTemplate['level']), query }).filter((t) => origin === 'all' || t.origin === origin),
    [visibleCatalog, level, query, origin],
  );
  const byOrigin: Record<Origin, number> = { builtin: visibleCatalog.length - counts.overrides - counts.custom, override: counts.overrides, custom: counts.custom };

  const resetOne = async (t: DocumentTemplate) => {
    const ok = await dialogs.confirm({
      title: 'Khôi phục về mẫu gốc?',
      text: `Mọi sửa đổi trên biểu mẫu "${t.title}" bị bỏ, biểu mẫu quay về mẫu gốc SCE. Có thể hoàn tác ngay sau khi khôi phục.`,
      confirmLabel: 'Đồng ý khôi phục', cancelLabel: 'Hủy', tone: 'warning',
    });
    if (ok) await run('templates.resetOne', { id: t.id }, { success: `Đã khôi phục mẫu gốc: ${t.title}` });
  };
  const resetAll = async () => {
    if (counts.overrides === 0) return toast.info('Chưa có biểu mẫu gốc nào bị sửa.');
    const ok = await dialogs.confirm({
      title: `Khôi phục ${counts.overrides} biểu mẫu gốc đã sửa?`,
      text: `${counts.overrides} biểu mẫu gốc đã sửa sẽ quay về mẫu chuẩn ban hành. ${counts.custom} biểu mẫu tùy chỉnh được giữ nguyên. Có thể hoàn tác ngay sau khi khôi phục.`,
      confirmLabel: 'Khôi phục tất cả', cancelLabel: 'Hủy', tone: 'warning',
    });
    if (ok) await run('templates.resetAll', {}, { success: 'Đã khôi phục toàn bộ biểu mẫu gốc.' });
  };
  const remove = async (t: DocumentTemplate) => {
    const ok = await dialogs.confirm({
      title: 'Xóa biểu mẫu này?',
      text: `Biểu mẫu "${t.title}" sẽ bị xóa khỏi kho biểu mẫu. Có thể hoàn tác ngay sau khi xóa.`,
      confirmLabel: 'Xóa biểu mẫu', cancelLabel: 'Hủy', tone: 'danger',
    });
    if (ok) await run('templates.deleteCustom', { id: t.id as CustomId, version: t.version! }, { success: `Đã xóa biểu mẫu: ${t.title}` });
  };

  const columns: Column<DocumentTemplate>[] = [
    { id: 'title', header: 'Tên biểu mẫu', cell: (t) => (
      <div>
        <p className="font-semibold text-ink">{t.title}</p>
        <p className="line-clamp-1 text-xs text-ink-muted">{t.description}</p>
        {t.origin !== 'builtin' && <p className="mt-1 md:hidden"><StatusBadge registry={TEMPLATE_ORIGINS} value={t.origin} size="sm" /></p>}
      </div>
    ) },
    { id: 'code', header: 'Mã hiệu', width: '8.5rem', hideOnMobile: true, cell: (t) => (t.code ? <span className="whitespace-nowrap text-sm text-ink">{t.code}</span> : <span className="whitespace-nowrap text-xs italic text-ink-muted">{NO_CODE_LABEL}</span>) },
    { id: 'level', header: LEVEL_TERM, width: '11rem', hideOnMobile: true, cell: (t) => <span className="whitespace-nowrap">{TEMPLATE_LEVELS[t.level].short}</span> },
    { id: 'kind', header: 'Định dạng', width: '6.5rem', hideOnMobile: true, cell: (t) => TEMPLATE_KINDS[t.kind].adminShort },
    // A badge only where the template differs from what shipped; a plain built-in needs no label.
    { id: 'status', header: 'Trạng thái', width: '7rem', hideOnMobile: true, cell: (t) => (t.origin === 'builtin' ? null : <StatusBadge registry={TEMPLATE_ORIGINS} value={t.origin} size="sm" />) },
    { id: 'actions', header: 'Thao tác', width: '5.5rem', align: 'right', cell: (t) => (
      <RowMenu
        label={`Thao tác với ${t.title}`}
        items={[
          { id: 'edit', label: 'Chỉnh sửa nội dung', icon: 'pencil', onSelect: () => setTarget({ kind: 'edit', template: t }) },
          { id: 'preview', label: 'Xem trước biểu mẫu', icon: 'eye', href: templateHref(t.id, null) },
          ...(t.origin === 'override' ? [{ id: 'reset', label: 'Khôi phục về mẫu gốc', icon: 'refresh' as const, onSelect: () => void resetOne(t) }] : []),
          ...(t.origin === 'custom' ? [{ id: 'delete', label: 'Xóa biểu mẫu', icon: 'trash' as const, tone: 'danger' as const, onSelect: () => void remove(t) }] : []),
        ]}
      />
    ) },
  ];

  return (
    <div className="space-y-4">
      <Tabs
        variant="segmented"
        value={level}
        onChange={setLevel}
        items={[
          { id: 'all', label: 'Tất cả', count: counts.total },
          ...TEMPLATE_LEVEL_VALUES.map((l) => ({ id: l, label: TEMPLATE_LEVELS[l].short, count: counts.byLevel[l] })),
        ]}
      />
      <FilterBar
        search={{ value: query, onChange: setQuery, placeholder: 'Tên biểu mẫu, mã hiệu hoặc mô tả' }}
        filters={[{
          id: 'origin', label: 'Trạng thái', value: origin, onChange: setOrigin,
          options: [{ value: 'all', label: 'Tất cả trạng thái' }, ...ORIGIN_VALUES.map((o) => ({ value: o, label: `${TEMPLATE_ORIGINS[o].short} (${byOrigin[o]})` }))],
        }]}
        trailing={
          <>
            <Button icon="plus" onClick={() => setTarget({ kind: 'create' })}>Thêm biểu mẫu mới</Button>
            <MenuButton
              label="Thêm thao tác"
              items={[
                { id: 'excel', label: 'Xuất danh mục (Excel)', icon: 'file-spreadsheet', onSelect: () => void downloadCatalogExcel(templates) },
                { id: 'reset-all', label: 'Khôi phục mẫu gốc SCE…', icon: 'refresh', tone: 'danger', onSelect: () => void resetAll() },
              ]}
            />
          </>
        }
      />
      <DataTable
        rows={rows}
        rowKey={(t) => t.id}
        numbered
        minWidth="60rem"
        empty={{ icon: 'search', title: 'Không tìm thấy biểu mẫu phù hợp', text: 'Đổi từ khóa, cấp ban hành hoặc trạng thái.' }}
        columns={columns}
      />

      {target && <TemplateEditor key={target.kind === 'edit' ? `${target.template.id}@${target.template.version}` : 'create'} target={target} onClose={() => setTarget(null)} />}
    </div>
  );
}
