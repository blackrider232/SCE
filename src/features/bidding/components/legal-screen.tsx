'use client';

import { useMemo, useState } from 'react';
import { useFieldArray } from 'react-hook-form';
import { z } from 'zod';
import {
  Button, DataTable, Dialog, FilterBar, Form, FormField, Icon, IconButton, RowMenu, Select, TextInput, useDialogs, useZodForm, type Column,
} from '@/components/ui';
import { newId, type SafeUrl } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { matchesQuery, parseSafeUrl } from '@/core/text';
import type { LegalCategory, LegalDoc, LegalDocId } from '../contract';
import { legalDocDraftSchema } from '../domain/schemas';

const normalUrl = (v: string) => parseSafeUrl(v.includes('://') ? v : `https://${v}`);
// The draft schema, with blank link rows allowed: they are dropped on save.
const formSchema = legalDocDraftSchema.extend({
  links: z.array(z.object({ name: z.string().trim().max(160), url: z.string().trim().refine((v) => v === '' || normalUrl(v) !== null, 'Đường dẫn phải là http(s)') })).max(10),
});
type FormValues = z.output<typeof formSchema>;

export const LEGAL_CATEGORY: Readonly<Record<LegalCategory, { title: string; subtitle: string }>> = {
  chung: { title: 'Căn cứ chung', subtitle: 'Căn cứ triển khai chung cho các gói thầu' },
  thamkhao: { title: 'Văn bản tham khảo', subtitle: 'Các văn bản pháp lý tham khảo' },
};

/** "Văn bản pháp lý": the legal basis and reference documents, each with its links; administrators keep the list. */
export function LegalScreen({ docs, canManage }: { docs: ReadonlyArray<LegalDoc>; canManage: boolean }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<LegalDoc | { category: LegalCategory } | null>(null);
  const shown = useMemo(() => docs.filter((d) => matchesQuery(q, d.number, d.title, ...d.links.map((l) => l.name))).toSorted((a, b) => a.sort - b.sort), [docs, q]);

  const remove = async (d: LegalDoc) => {
    if (await dialogs.confirm({ title: 'Xóa văn bản?', text: `${d.number}: ${d.title}`, confirmLabel: 'Xóa', tone: 'danger' })) {
      await run('bidding.legal.delete', { id: d.id, version: d.version }, { success: 'Đã xóa văn bản' });
    }
  };
  const columns: Column<LegalDoc>[] = [
    { id: 'number', header: 'Số hiệu', width: '14rem', sortValue: (d) => d.number, cell: (d) => <span className="font-medium text-ink">{d.number}</span> },
    { id: 'title', header: 'Trích yếu', cell: (d) => d.title, sortValue: (d) => d.title },
    {
      id: 'links', header: 'Tệp, đường dẫn', width: '16rem', hideOnMobile: true,
      cell: (d) => d.links.length === 0 ? <span className="text-ink-muted">—</span> : (
        <ul className="space-y-0.5">
          {d.links.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 text-link hover:underline">
                <Icon name="external-link" size={12} className="shrink-0" /><span className="truncate">{l.name || 'Mở văn bản'}</span><span className="sr-only">(mở tab mới)</span>
              </a>
            </li>
          ))}
        </ul>
      ),
    },
    ...(canManage ? [{
      id: 'actions', header: '', width: '3rem', align: 'right' as const,
      cell: (d: LegalDoc) => <RowMenu label={`Thao tác với văn bản ${d.number}`} items={[
        { id: 'edit', label: 'Sửa', icon: 'pencil', onSelect: () => setEditing(d) },
        { id: 'delete', label: 'Xóa', icon: 'trash', tone: 'danger', onSelect: () => void remove(d) },
      ]} />,
    }] : []),
  ];

  return (
    <div className="space-y-4">
      <FilterBar search={{ value: q, onChange: setQ, placeholder: 'Số hiệu, trích yếu văn bản' }} />
      {(['chung', 'thamkhao'] as const).map((cat) => (
        <section key={cat} aria-label={LEGAL_CATEGORY[cat].title} className="space-y-2">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <h2 className="text-md font-semibold text-ink">{LEGAL_CATEGORY[cat].title}</h2>
              <p className="text-xs text-ink-muted">{LEGAL_CATEGORY[cat].subtitle}</p>
            </div>
            {canManage && <Button variant="secondary" icon="plus" onClick={() => setEditing({ category: cat })}>Thêm văn bản</Button>}
          </div>
          <DataTable
            rows={shown.filter((d) => d.category === cat)}
            columns={columns}
            rowKey={(d) => d.id}
            numbered
            empty={{ icon: 'landmark', title: q ? 'Không có văn bản phù hợp' : 'Chưa có văn bản', text: q ? 'Thử từ khóa khác.' : 'Quản trị viên bổ sung văn bản vào danh mục.' }}
          />
        </section>
      ))}
      {editing && <LegalDocDialog doc={'id' in editing ? editing : null} category={editing.category} onClose={() => setEditing(null)} />}
    </div>
  );
}

function LegalDocDialog({ doc, category, onClose }: { doc: LegalDoc | null; category: LegalCategory; onClose: () => void }) {
  const run = useCommand();
  const form = useZodForm(formSchema, {
    defaultValues: { category, number: doc?.number ?? '', title: doc?.title ?? '', links: doc ? doc.links.map((l) => ({ ...l })) : [{ name: '', url: '' }] },
  });
  const rows = useFieldArray({ control: form.control, name: 'links' });
  const submit = async (draft: FormValues) => {
    const clean = { ...draft, links: draft.links.filter((l) => l.url).map((l) => ({ name: l.name, url: normalUrl(l.url) as SafeUrl })) };
    const done = await run('bidding.legal.save', { id: doc?.id ?? (newId<'BidLegalDoc'>() as LegalDocId), version: doc?.version ?? null, draft: clean }, { success: doc ? 'Đã lưu văn bản' : 'Đã thêm văn bản' });
    if (done) onClose();
  };
  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} icon="landmark" size="lg" title={doc ? 'Sửa văn bản pháp lý' : 'Thêm văn bản pháp lý'}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button icon="check" loading={form.formState.isSubmitting} onClick={() => void form.handleSubmit(submit)()}>Lưu văn bản</Button></>}>
      <Form form={form} onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Nhóm" name="category"><Select name="category" options={[{ value: 'chung', label: LEGAL_CATEGORY.chung.title }, { value: 'thamkhao', label: LEGAL_CATEGORY.thamkhao.title }]} /></FormField>
          <FormField label="Số hiệu" name="number" required><TextInput name="number" placeholder="22/2023/QH15" /></FormField>
        </div>
        <FormField label="Trích yếu" name="title" required><TextInput name="title" placeholder="Luật Đấu thầu" /></FormField>
        <div className="space-y-2">
          {rows.fields.map((f, i) => (
            <div key={f.id} className="flex items-start gap-2">
              <div className="w-2/5"><FormField label={`Tên tệp ${i + 1}`} name={`links.${i}.name`}><TextInput name={`links.${i}.name`} placeholder="Toàn văn" /></FormField></div>
              <div className="min-w-0 flex-1"><FormField label="Đường dẫn" name={`links.${i}.url`}><TextInput name={`links.${i}.url`} type="url" placeholder="https://…" /></FormField></div>
              <div className="pt-6"><IconButton icon="x" label={`Bỏ đường dẫn ${i + 1}`} onClick={() => rows.remove(i)} /></div>
            </div>
          ))}
          <Button variant="ghost" icon="plus" disabled={rows.fields.length >= 10} onClick={() => rows.append({ name: '', url: '' })}>Thêm đường dẫn</Button>
        </div>
      </Form>
    </Dialog>
  );
}
