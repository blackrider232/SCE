'use client';

import { useState } from 'react';
import { useFieldArray } from 'react-hook-form';
import { z } from 'zod';
import {
  Alert, Badge, Button, Checkbox, Dialog, EmptyState, FileInput, Form, FormField, Icon, IconButton, NumberInput, RowMenu, Select, TextInput,
  cn, useDialogs, useToast, useZodForm,
} from '@/components/ui';
import { newId, type SafeUrl } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { uploadNasFile } from '@/core/nas/connector';
import type { BidPackage, DayType, PackageId, ProcessId, ProcessTemplate } from '../contract';
import { templateDownloadUrl } from '../domain/board';
import { DAY_TYPE } from '../domain/schedule';
import { parseBidResourceUrl } from '../domain/schemas';
import { DayNorm } from './dialogs';

const editorSchema = z.object({
  title: z.string().trim().min(1, 'Nhập tên quy trình').max(200, 'Tối đa 200 ký tự'),
  steps: z.array(z.object({
    name: z.string().trim().min(1, 'Nhập tên bước').max(300, 'Tối đa 300 ký tự'),
    originalName: z.string().optional(),
    stepUid: z.string().optional(),
    prevNames: z.array(z.string()).optional(),
    days: z.number({ error: 'Nhập số ngày' }).int().min(0, 'Không âm').max(365, 'Tối đa 365'),
    dayType: z.enum(['workday', 'calendar']),
    formName: z.string().trim().max(160),
    formUrl: z.string().trim().refine((v) => v === '' || parseBidResourceUrl(v) !== null, 'Đường dẫn phải là http(s), biểu mẫu nội bộ hoặc NAS'),
  })).min(1, 'Quy trình cần ít nhất một bước').max(120, 'Tối đa 120 bước'),
});
type Editor = z.output<typeof editorSchema>;

const totalNorm = (p: Pick<ProcessTemplate, 'steps'>) => {
  const sum = (t: DayType) => p.steps.filter((s) => s.dayType === t).reduce((a, s) => a + s.days, 0);
  return [sum('workday') && `${sum('workday')} ${DAY_TYPE.workday.short}`, sum('calendar') && `${sum('calendar')} ${DAY_TYPE.calendar.short}`].filter(Boolean).join(' + ') || 'Cùng ngày';
};

/** "Quy trình mẫu": the standard steps of each procurement method; administrators edit them, their forms, and sync to packages. */
export function ProcessesScreen({
  processes,
  packages = [],
  canManage,
}: {
  processes: ReadonlyArray<ProcessTemplate>;
  packages?: ReadonlyArray<BidPackage>;
  canManage: boolean;
}) {
  const run = useCommand();
  const dialogs = useDialogs();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ProcessTemplate | 'new' | null>(null);
  const [syncTarget, setSyncTarget] = useState<ProcessTemplate | null>(null);
  const selected = processes.find((p) => p.id === selectedId) ?? processes[0] ?? null;

  const remove = async (p: ProcessTemplate) => {
    const ok = await dialogs.confirm({
      title: 'Xóa quy trình mẫu?',
      text: `"${p.title}" sẽ không còn để chọn khi thêm gói thầu. Gói thầu đã tạo theo quy trình này giữ nguyên các bước.`,
      confirmLabel: 'Xóa',
      tone: 'danger',
    });
    if (ok) await run('bidding.processes.delete', { id: p.id, version: p.version }, { success: 'Đã xóa quy trình mẫu' });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-ink-muted">
          Khi thêm gói thầu, các bước được sao từ quy trình mẫu và tính hạn chót từ ngày bắt đầu. Quản trị viên có thể sửa quy trình và bấm &quot;Đồng bộ sang gói thầu&quot; để cập nhật cho các gói đang triển khai.
        </p>
        {canManage && <Button icon="plus" onClick={() => setEditing('new')}>Tạo quy trình</Button>}
      </div>
      {processes.length === 0 ? (
        <div className="rounded-card border border-line bg-surface"><EmptyState icon="layers" title="Chưa có quy trình mẫu" text="Quản trị viên tạo quy trình để chuyên viên lập gói thầu." /></div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <nav aria-label="Danh sách quy trình mẫu" className="lg:col-span-4">
            <ul className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
              {processes.map((p) => (
                <li key={p.id} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    aria-current={selected?.id === p.id ? 'true' : undefined}
                    onClick={() => setSelectedId(p.id)}
                    className={cn('flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface-2', selected?.id === p.id && 'bg-selected')}
                  >
                    <Icon name="layers" size={16} className="mt-0.5 shrink-0 text-ink-muted" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-ink">{p.title}</span>
                      <span className="text-xs text-ink-muted">{p.steps.length} bước · {totalNorm(p)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          {selected && (
            <section aria-label={selected.title} className="overflow-hidden rounded-card border border-line bg-surface shadow-card lg:col-span-8">
              <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
                <div className="min-w-0 flex-1">
                  <h2 className="text-md font-semibold text-ink">{selected.title}</h2>
                  <p className="text-xs text-ink-muted">{selected.steps.length} bước · tổng định mức {totalNorm(selected)}</p>
                </div>
                {canManage && (
                  <>
                    {packages.length > 0 && (
                      <Button type="button" variant="secondary" icon="refresh" onClick={() => setSyncTarget(selected)}>
                        Đồng bộ sang gói thầu
                      </Button>
                    )}
                    <Button type="button" variant="secondary" icon="pencil" onClick={() => setEditing(selected)}>Sửa quy trình</Button>
                    <RowMenu label={`Thao tác với quy trình ${selected.title}`} items={[
                      { id: 'copy', label: 'Nhân bản thành quy trình mới', icon: 'copy', onSelect: () => setEditing({ ...selected, id: '' as ProcessId, title: `${selected.title} (bản sao)` }) },
                      { id: 'delete', label: 'Xóa quy trình', icon: 'trash', tone: 'danger', onSelect: () => void remove(selected) },
                    ]} />
                  </>
                )}
              </header>
              <ol className="divide-y divide-line">
                {selected.steps.map((s, i) => {
                  const download = s.templateForm ? templateDownloadUrl(s.templateForm.url) : null;
                  return (
                    <li key={`${s.stepUid ?? i}-${s.name}`} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5">
                      <span className="w-6 shrink-0 pt-0.5 text-right text-xs tabular-nums text-ink-muted">{i + 1}</span>
                      <div className="min-w-0 flex-1 basis-64">
                        <p className="text-sm text-ink">{s.name}</p>
                        {s.templateForm && (
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs">
                            <a href={download ?? s.templateForm.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-link hover:underline">
                              <Icon name="download" size={12} />Tải {s.templateForm.name}<span className="sr-only"> (mở tab mới)</span>
                            </a>
                          </p>
                        )}
                      </div>
                      <DayNorm step={s} />
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
        </div>
      )}
      {editing && <ProcessEditor process={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(id) => setSelectedId(id)} />}
      {syncTarget && <SyncProcessDialog process={syncTarget} packages={packages} onClose={() => setSyncTarget(null)} />}
    </div>
  );
}

function ProcessEditor({ process, onClose, onSaved }: { process: ProcessTemplate | null; onClose: () => void; onSaved: (id: string) => void }) {
  const run = useCommand();
  const toast = useToast();
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  const isNew = !process || process.id === '';
  const form = useZodForm(editorSchema, {
    defaultValues: {
      title: process?.title ?? '',
      steps: process
        ? process.steps.map((s) => ({
            name: s.name,
            originalName: s.name,
            stepUid: s.stepUid || `st_${newId<'BidStep'>().slice(0, 12)}`,
            prevNames: [...(s.prevNames ?? [])],
            days: s.days,
            dayType: s.dayType,
            formName: s.templateForm?.name ?? '',
            formUrl: s.templateForm?.url ?? '',
          }))
        : [{ name: '', originalName: '', stepUid: `st_${newId<'BidStep'>().slice(0, 12)}`, prevNames: [], days: 0, dayType: 'workday' as const, formName: '', formUrl: '' }],
    },
  });
  const rows = useFieldArray({ control: form.control, name: 'steps' });

  const uploadStepForm = async (index: number, file: File | null) => {
    if (!file) return;
    setUploadingIndex(index);
    try {
      const res = await uploadNasFile(file, 'dauthau');
      form.setValue(`steps.${index}.formName`, res.name, { shouldDirty: true });
      form.setValue(`steps.${index}.formUrl`, res.url, { shouldDirty: true });
      toast.success(`Đã gắn biểu mẫu cho bước ${index + 1}: ${res.name}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Không tải được biểu mẫu lên NAS.');
    } finally {
      setUploadingIndex(null);
    }
  };

  const submit = async (v: Editor) => {
    const id = isNew ? (newId<'BidProcess'>() as ProcessId) : process.id;
    const draft = {
      title: v.title,
      steps: v.steps.map((s) => {
        const nextPrev = new Set(s.prevNames ?? []);
        if (s.originalName && s.originalName.trim() !== '' && s.originalName.trim() !== s.name.trim()) {
          nextPrev.add(s.originalName.trim());
        }
        const safeUrl = s.formUrl ? parseBidResourceUrl(s.formUrl) : null;
        return {
          name: s.name,
          days: s.days,
          dayType: s.dayType,
          templateForm: safeUrl ? { name: s.formName || 'Biểu mẫu', url: safeUrl as SafeUrl } : null,
          stepUid: s.stepUid || `st_${newId<'BidStep'>().slice(0, 12)}`,
          ...(nextPrev.size > 0 ? { prevNames: [...nextPrev] } : {}),
        };
      }),
    };
    const saved = await run('bidding.processes.save', { id, version: isNew ? null : process.version, draft }, { success: isNew ? 'Đã tạo quy trình mẫu' : 'Đã lưu quy trình mẫu' });
    if (saved) {
      onSaved(saved.id);
      onClose();
    }
  };
  const stepsError = form.formState.errors.steps?.root?.message ?? form.formState.errors.steps?.message;
  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} icon="layers" size="3xl" title={isNew ? 'Tạo quy trình mẫu' : 'Sửa quy trình mẫu'}
      subtitle="Số ngày là định mức tính từ hạn chót của bước trước (bước đầu tính từ ngày bắt đầu)"
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button icon="check" loading={form.formState.isSubmitting || uploadingIndex !== null} onClick={() => void form.handleSubmit(submit)()}>Lưu quy trình</Button></>}>
      <Form form={form} onSubmit={submit} className="space-y-4">
        <FormField label="Tên quy trình" name="title" required><TextInput name="title" placeholder="Ví dụ: Chào hàng cạnh tranh" /></FormField>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">Các bước <Badge tone="slate">{rows.fields.length}</Badge></h3>
            <span className="text-xs text-ink-muted">Biểu mẫu hỗ trợ tệp .docx (tối đa 25 MB) hoặc đường dẫn trực tiếp.</span>
          </div>
          {rows.fields.map((f, i) => (
            <fieldset key={f.id} className="rounded-card border border-line bg-surface-2 p-3">
              <legend className="sr-only">Bước {i + 1}</legend>
              <div className="flex items-start gap-2">
                <span className="w-6 shrink-0 pt-7 text-right text-xs tabular-nums text-ink-muted">{i + 1}</span>
                <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-7"><FormField label="Tên bước" name={`steps.${i}.name`} required><TextInput name={`steps.${i}.name`} /></FormField></div>
                  <div className="sm:col-span-2"><FormField label="Số ngày" name={`steps.${i}.days`}><NumberInput name={`steps.${i}.days`} min={0} max={365} /></FormField></div>
                  <div className="sm:col-span-3">
                    <FormField label="Loại ngày" name={`steps.${i}.dayType`}>
                      <Select name={`steps.${i}.dayType`} options={[{ value: 'workday', label: DAY_TYPE.workday.label }, { value: 'calendar', label: DAY_TYPE.calendar.label }]} />
                    </FormField>
                  </div>
                  <div className="sm:col-span-4"><FormField label="Biểu mẫu công đoạn" name={`steps.${i}.formName`}><TextInput name={`steps.${i}.formName`} placeholder="BM01A.docx" /></FormField></div>
                  <div className="sm:col-span-5"><FormField label="Đường dẫn biểu mẫu" name={`steps.${i}.formUrl`}><TextInput name={`steps.${i}.formUrl`} type="url" placeholder="https://… hoặc ./bieu_mau_goc/…" /></FormField></div>
                  <div className="sm:col-span-3">
                    <p className="mb-1 text-xs font-medium text-ink-2">Tải lên .docx</p>
                    <FileInput
                      name={`step-form-file-${f.id}`}
                      accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      maxBytes={25 * 1024 * 1024}
                      disabled={uploadingIndex === i}
                      label={`Tải biểu mẫu cho bước ${i + 1}`}
                      onChange={(file) => void uploadStepForm(i, file)}
                    />
                  </div>
                </div>
                <div className="flex shrink-0 flex-col gap-1 pt-6">
                  <IconButton icon="chevron-up" label={`Chuyển bước ${i + 1} lên`} disabled={i === 0} onClick={() => rows.move(i, i - 1)} />
                  <IconButton icon="chevron-down" label={`Chuyển bước ${i + 1} xuống`} disabled={i === rows.fields.length - 1} onClick={() => rows.move(i, i + 1)} />
                  <IconButton icon="trash" label={`Xóa bước ${i + 1}`} disabled={rows.fields.length === 1} onClick={() => rows.remove(i)} />
                </div>
              </div>
            </fieldset>
          ))}
          {stepsError && <Alert tone="danger">{stepsError}</Alert>}
          <Button type="button" variant="ghost" icon="plus" onClick={() => rows.append({ name: '', originalName: '', stepUid: `st_${newId<'BidStep'>().slice(0, 12)}`, prevNames: [], days: 1, dayType: 'workday', formName: '', formUrl: '' })}>Thêm bước</Button>
        </div>
      </Form>
    </Dialog>
  );
}

function SyncProcessDialog({
  process,
  packages,
  onClose,
}: {
  process: ProcessTemplate;
  packages: ReadonlyArray<BidPackage>;
  onClose: () => void;
}) {
  const run = useCommand();
  const livePackages = packages.filter((p) => !p.archived);
  const matching = livePackages.filter((p) => p.processTitle === process.title);
  const initialSelected = new Set((matching.length > 0 ? matching : livePackages).map((p) => p.id as string));

  const [selectedIds, setSelectedIds] = useState<Set<string>>(initialSelected);
  const [updateExisting, setUpdateExisting] = useState(true);
  const [addMissing, setAddMissing] = useState(true);
  const [reorderAndRecalc, setReorderAndRecalc] = useState(false);
  const [removeDeleted, setRemoveDeleted] = useState(false);
  const [busy, setBusy] = useState(false);

  const togglePkg = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const submit = async () => {
    if (selectedIds.size === 0) return;
    setBusy(true);
    const res = await run(
      'bidding.processes.sync',
      {
        processId: process.id,
        packageIds: [...selectedIds] as PackageId[],
        updateExisting,
        addMissing,
        reorderAndRecalc,
        removeDeleted,
      },
      { success: `Đã đồng bộ quy trình "${process.title}"` },
    );
    setBusy(false);
    if (res) onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      icon="refresh"
      size="lg"
      title={`Đồng bộ quy trình: ${process.title}`}
      subtitle="Đối chiếu theo mã bước chuẩn, tên bước hoặc tên bước cũ để bảo toàn tiến độ đã làm."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="button" icon="check" loading={busy} disabled={selectedIds.size === 0} onClick={() => void submit()}>
            Đồng bộ {selectedIds.size} gói thầu
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <fieldset className="space-y-1 rounded-card border border-line bg-surface-2 p-3">
          <legend className="px-1 text-xs font-semibold text-ink">Tùy chọn đồng bộ</legend>
          <Checkbox name="sync-update" label="Cập nhật tên bước, định mức và biểu mẫu công đoạn hiện có" checked={updateExisting} onChange={setUpdateExisting} />
          <Checkbox name="sync-add" label="Thêm các bước mới từ quy trình mẫu còn thiếu" checked={addMissing} onChange={setAddMissing} />
          <Checkbox name="sync-reorder" label="Sắp xếp lại thứ tự chuẩn và tính lại hạn chót cho các bước chưa xong" checked={reorderAndRecalc} onChange={setReorderAndRecalc} />
          <Checkbox name="sync-remove" label="Xóa các bước mẫu cũ đã bỏ (giữ nguyên bước đã xong và bước phát sinh)" checked={removeDeleted} onChange={setRemoveDeleted} />
        </fieldset>

        <fieldset className="space-y-2 rounded-card border border-line bg-surface p-3">
          <legend className="px-1 text-xs font-semibold text-ink">
            Chọn gói thầu áp dụng ({selectedIds.size}/{livePackages.length})
          </legend>
          {livePackages.length === 0 ? (
            <p className="text-sm text-ink-muted">Không có gói thầu đang hoạt động để đồng bộ.</p>
          ) : (
            <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
              {livePackages.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 rounded-control px-2 hover:bg-surface-2">
                  <div className="min-w-0 flex-1">
                    <Checkbox
                      name={`sync-pkg-${p.id}`}
                      label={p.name}
                      description={`${p.processTitle} · ${p.ownerName}`}
                      checked={selectedIds.has(p.id)}
                      onChange={(checked) => togglePkg(p.id, checked)}
                    />
                  </div>
                  {p.processTitle === process.title && <Badge tone="blue">Cùng quy trình</Badge>}
                </div>
              ))}
            </div>
          )}
        </fieldset>
      </div>
    </Dialog>
  );
}
