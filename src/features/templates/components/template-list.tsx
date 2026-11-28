'use client';

import { Badge, EmptyState, RowMenu, cn, type RowMenuItem } from '@/components/ui';
import type { DocumentTemplate } from '../contract';
import { hasDataTable } from '../domain/catalog';
import { TEMPLATE_KINDS } from '../domain/levels';

export interface ListActions {
  word(t: DocumentTemplate): void;
  excel(t: DocumentTemplate): void;
  printHref(t: DocumentTemplate): string;
}

/** The selectable catalog. Selecting is a real button, so the list works with the keyboard and a screen reader (m3 B39). */
export function TemplateList({ templates, selectedId, onSelect, actions }: {
  templates: ReadonlyArray<DocumentTemplate>;
  selectedId: string;
  onSelect: (id: string) => void;
  actions: ListActions;
}) {
  if (templates.length === 0) return <EmptyState icon="search" title="Không tìm thấy biểu mẫu phù hợp." text="Đổi từ khóa hoặc chọn nhóm khác." />;
  return (
    <ul className="-mx-1 divide-y divide-line lg:max-h-screen lg:overflow-y-auto">
      {templates.map((t) => {
        const selected = t.id === selectedId;
        const menu: RowMenuItem[] = [
          { id: 'word', label: 'Tải Word (.doc)', icon: 'download', onSelect: () => actions.word(t) },
          ...(hasDataTable(t.content) ? [{ id: 'excel', label: 'Tải Excel (.xlsx)', icon: 'file-spreadsheet' as const, onSelect: () => actions.excel(t) }] : []),
          { id: 'print', label: 'In / PDF', icon: 'printer', href: actions.printHref(t) },
        ];
        return (
          <li key={t.id} className={cn('flex items-start gap-1 border-l-2 py-1 pl-2.5 pr-1', selected ? 'border-link bg-selected' : 'border-transparent hover:bg-surface-2')}>
            <button type="button" aria-pressed={selected} onClick={() => onSelect(t.id)} className="min-h-touch min-w-0 flex-1 py-1.5 text-left">
              {/* The code (when there is one) leads, so a list of "GM-…" reads like the register it is; Word is the default kind and goes unsaid. */}
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-2">
                {t.code && <span className="font-medium">{t.code}</span>}
                {t.kind !== 'doc' && <Badge tone={TEMPLATE_KINDS[t.kind].tone}>{TEMPLATE_KINDS[t.kind].short}</Badge>}
              </span>
              <span className="line-clamp-2 block text-sm font-medium text-ink">{t.title}</span>
            </button>
            <RowMenu label={`Thao tác với ${t.title}`} items={menu} />
          </li>
        );
      })}
    </ul>
  );
}
