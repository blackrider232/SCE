'use client';

import { useEffect, useState } from 'react';
import { useFieldArray, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
  Alert, Badge, Button, Checkbox, DateInput, Dialog, FileInput, Form, FormField, Icon, IconButton, MoneyInput, Select, Textarea, TextInput,
  downloadBlob, useSettings, useToast, useZodForm,
} from '@/components/ui';
import { newId, type EventId, type IsoDate, type SafeUrl, type UserId } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { formatVNDate, formatVNTime } from '@/core/dates';
import { uploadNasFile } from '@/core/nas/connector';
import { fileNameStem } from '@/core/text';
import type { Activity, BidPackage, BidStep, EventSummaryRef, Mission, MissionId, PackageId, ProcessTemplate, StepId, SubTask } from '../contract';
import { templateDownloadUrl } from '../domain/board';
import {
  BIDDING_METHODS, CONTRACT_TYPES, QUICK_COPY_FIELDS, STEP_TEMPLATE_VAR_DEFS,
  buildPackageTemplateVariables, defaultBiddingMethodForProcess, fillDocxArrayBuffer, isDocxTemplateForm, isPdfLink,
} from '../domain/docx-fill';
import { DAY_TYPE } from '../domain/schedule';
import {
  PACKAGE_PATCH_KEYS, missionDraftSchema, packageCreateSchema, packagePatchSchema, parseBidResourceUrl, stepEditSchema,
  type MissionDraft, type PackageCreate, type PackagePatch,
} from '../domain/schemas';

export interface Officer { id: UserId; name: string; department: string | null }

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const ownerOptions = (officers: ReadonlyArray<Officer>, current: { id: UserId | null; name: string } | null) => {
  const list = officers.map((o) => ({ value: o.id as string, label: o.department ? `${o.name} (${o.department})` : o.name }));
  if (current?.id && !officers.some((o) => o.id === current.id)) list.unshift({ value: current.id, label: current.name });
  return list;
};

const eventOptions = (events: ReadonlyArray<EventSummaryRef>) => [
  { value: '', label: 'Không gắn sự kiện' },
  ...events.map((e) => ({ value: e.id as string, label: `${e.name} (${formatVNDate(e.eventDate)})` })),
];

const footer = (onClose: () => void, label: string, submit: () => void, busy: boolean) => (
  <>
    <Button variant="secondary" onClick={onClose}>Hủy</Button>
    <Button icon="check" loading={busy} onClick={submit}>{label}</Button>
  </>
);

async function copyText(val: string, label: string, toast: ReturnType<typeof useToast>) {
  try {
    await navigator.clipboard.writeText(val);
    toast.success(`Đã sao chép: ${label}`);
  } catch {
    toast.info(`Giá trị ${label}: ${val}`);
  }
}

export function MissionDialog({ mission, onClose }: { mission: Mission | null; onClose: () => void }) {
  const run = useCommand();
  const form = useZodForm(missionDraftSchema, { defaultValues: { name: mission?.name ?? '', deadline: mission?.deadline ?? '' } });
  const submit = async (draft: MissionDraft) => {
    const done = mission
      ? await run('bidding.missions.update', { id: mission.id, version: mission.version, draft }, { success: 'Đã lưu nhiệm vụ' })
      : await run('bidding.missions.create', { id: newId<'BidMission'>() as MissionId, draft }, { success: 'Đã tạo nhiệm vụ' });
    if (done) onClose();
  };
  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} icon="briefcase" size="md" title={mission ? 'Sửa nhiệm vụ' : 'Tạo nhiệm vụ'} subtitle="Nhiệm vụ chính gồm các gói thầu, nhiệm vụ cụ thể"
      footer={footer(onClose, 'Lưu nhiệm vụ', () => void form.handleSubmit(submit)(), form.formState.isSubmitting)}>
      <Form form={form} onSubmit={submit} className="space-y-4">
        <FormField label="Tên nhiệm vụ" name="name" required><TextInput name="name" placeholder="Ví dụ: Mua sắm, thuê dịch vụ CNTT năm 2027" /></FormField>
        <FormField label="Thời hạn hoàn thành" name="deadline" required><DateInput name="deadline" /></FormField>
      </Form>
    </Dialog>
  );
}

export function PackageCreateDialog({ missionId, processes, officers, events = [], defaultEventId = null, me, today, onClose }: {
  missionId: MissionId;
  processes: ReadonlyArray<ProcessTemplate>;
  officers: ReadonlyArray<Officer>;
  events?: ReadonlyArray<EventSummaryRef>;
  defaultEventId?: EventId | null;
  me: { id: UserId; name: string };
  today: IsoDate;
  onClose: () => void;
}) {
  const run = useCommand();
  const initialProcess = processes[0];
  const form = useZodForm(packageCreateSchema, {
    defaultValues: {
      name: '',
      processId: initialProcess?.id ?? '',
      biddingMethod: initialProcess ? defaultBiddingMethodForProcess(initialProcess.key) : BIDDING_METHODS[0],
      contractType: CONTRACT_TYPES[0],
      eventId: defaultEventId ?? '',
      startDate: today,
      ownerUserId: me.id,
    },
  });
  const selectedProcessId = useWatch({ control: form.control, name: 'processId' });
  useEffect(() => {
    const proc = processes.find((p) => p.id === selectedProcessId);
    if (!proc) return;
    if (!form.getFieldState('biddingMethod').isDirty) {
      form.setValue('biddingMethod', defaultBiddingMethodForProcess(proc.key), { shouldDirty: false });
    }
  }, [selectedProcessId, processes, form]);

  const submit = async (draft: PackageCreate) => {
    if (await run('bidding.packages.create', { id: newId<'BidPackage'>() as PackageId, missionId, draft }, { success: 'Đã thêm gói thầu' })) onClose();
  };
  const options = officers.length > 0 ? ownerOptions(officers, { id: me.id, name: me.name }) : [{ value: me.id as string, label: me.name }];
  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} icon="plus" size="lg" title="Thêm gói thầu, nhiệm vụ cụ thể" subtitle="Các bước và hạn chót được lập theo quy trình mẫu, tính từ ngày bắt đầu"
      footer={footer(onClose, 'Thêm gói thầu', () => void form.handleSubmit(submit)(), form.formState.isSubmitting)}>
      <Form form={form} onSubmit={submit} className="space-y-4">
        <FormField label="Quy trình áp dụng" name="processId" required>
          <Select name="processId" options={processes.map((p) => ({ value: p.id as string, label: `${p.title} (${p.steps.length} bước)` }))} />
        </FormField>
        <FormField label="Tên gói thầu, nhiệm vụ cụ thể" name="name" required><TextInput name="name" placeholder="Ví dụ: Mua sắm 10 máy tính" /></FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Hình thức lựa chọn nhà thầu" name="biddingMethod">
            <Select name="biddingMethod" options={BIDDING_METHODS.map((m) => ({ value: m, label: m }))} />
          </FormField>
          <FormField label="Loại hợp đồng" name="contractType">
            <Select name="contractType" options={CONTRACT_TYPES.map((c) => ({ value: c, label: c }))} />
          </FormField>
          <FormField label="Ngày bắt đầu" name="startDate" required><DateInput name="startDate" showHolidays /></FormField>
          <FormField label="Chuyên viên phụ trách" name="ownerUserId"><Select name="ownerUserId" options={options} /></FormField>
        </div>
        {events.length > 0 && (
          <FormField label="Gắn với sự kiện tổ chức" name="eventId" hint="Liên kết để tự động hiển thị tiến độ gói thầu này trong mục Kế hoạch của sự kiện">
            <Select name="eventId" options={eventOptions(events)} />
          </FormField>
        )}
      </Form>
    </Dialog>
  );
}

export function PackageEditDialog({ pkg, officers, events = [], onClose }: {
  pkg: BidPackage;
  officers: ReadonlyArray<Officer>;
  events?: ReadonlyArray<EventSummaryRef>;
  onClose: () => void;
}) {
  const run = useCommand();
  const methodValue = pkg.biddingMethod || defaultBiddingMethodForProcess(pkg.processTitle);
  const methodOptions = BIDDING_METHODS.includes(methodValue as (typeof BIDDING_METHODS)[number])
    ? BIDDING_METHODS.map((m) => ({ value: m, label: m }))
    : [{ value: methodValue, label: methodValue }, ...BIDDING_METHODS.map((m) => ({ value: m, label: m }))];

  const form = useZodForm(packagePatchSchema, {
    defaultValues: {
      name: pkg.name,
      startDate: pkg.startDate,
      ownerUserId: pkg.ownerUserId ?? '',
      biddingMethod: methodValue,
      contractType: pkg.contractType || CONTRACT_TYPES[0],
      eventId: pkg.eventId ?? '',
      budget: pkg.budget ?? undefined,
      winningBid: pkg.winningBid ?? undefined,
      contractor: pkg.contractor,
      contractDate: pkg.contractDate ?? '',
    },
  });
  const submit = async (values: PackagePatch) => {
    const dirty = form.formState.dirtyFields as Record<string, unknown>;
    const patch = Object.fromEntries(PACKAGE_PATCH_KEYS.filter((k) => k in dirty).map((k) => [k, values[k]])) as PackagePatch;
    if (await run('bidding.packages.update', { id: pkg.id, version: pkg.version, patch }, { success: 'Đã lưu gói thầu' })) onClose();
  };
  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} icon="pencil" size="lg" title="Sửa thông tin gói thầu" subtitle={pkg.name}
      footer={footer(onClose, 'Lưu thay đổi', () => void form.handleSubmit(submit)(), form.formState.isSubmitting)}>
      <Form form={form} onSubmit={submit} className="space-y-4">
        <FormField label="Tên gói thầu" name="name" required><TextInput name="name" /></FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Hình thức lựa chọn nhà thầu" name="biddingMethod">
            <Select name="biddingMethod" options={methodOptions} />
          </FormField>
          <FormField label="Loại hợp đồng" name="contractType">
            <Select name="contractType" options={CONTRACT_TYPES.map((c) => ({ value: c, label: c }))} />
          </FormField>
          <FormField label="Ngày bắt đầu" name="startDate" hint="Đổi ngày bắt đầu sẽ tính lại hạn chót của các bước"><DateInput name="startDate" showHolidays /></FormField>
          <FormField label="Chuyên viên phụ trách" name="ownerUserId">
            <Select name="ownerUserId" options={officers.length > 0 ? ownerOptions(officers, { id: pkg.ownerUserId, name: pkg.ownerName }) : [{ value: pkg.ownerUserId ?? '', label: pkg.ownerName }]} disabled={officers.length === 0} />
          </FormField>
          <FormField label="Giá dự toán" name="budget"><MoneyInput name="budget" /></FormField>
          <FormField label="Giá trúng thầu" name="winningBid"><MoneyInput name="winningBid" /></FormField>
          <FormField label="Nhà thầu thực hiện" name="contractor"><TextInput name="contractor" /></FormField>
          <FormField label="Ngày ký hợp đồng" name="contractDate"><DateInput name="contractDate" /></FormField>
        </div>
        {events.length > 0 && (
          <FormField label="Gắn với sự kiện tổ chức" name="eventId" hint="Liên kết để tự động hiển thị tiến độ gói thầu này trong mục Kế hoạch của sự kiện">
            <Select name="eventId" options={eventOptions(events)} />
          </FormField>
        )}
      </Form>
    </Dialog>
  );
}

export function NoteDialog({ pkg, onClose }: { pkg: BidPackage; onClose: () => void }) {
  const run = useCommand();
  const form = useZodForm(z.object({ note: z.string().trim().max(4000, 'Tối đa 4000 ký tự') }), { defaultValues: { note: pkg.note } });
  const submit = async ({ note }: { note: string }) => {
    if (await run('bidding.packages.setNote', { id: pkg.id, version: pkg.version, note }, { success: note ? 'Đã lưu ghi chú' : 'Đã xóa ghi chú' })) onClose();
  };
  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} icon="pencil" size="md" title="Ghi chú gói thầu" subtitle={pkg.name}
      footer={footer(onClose, 'Lưu ghi chú', () => void form.handleSubmit(submit)(), form.formState.isSubmitting)}>
      <Form form={form} onSubmit={submit}>
        <FormField label="Ghi chú, trao đổi" name="note" hint="Hiển thị trên gói thầu, trong Excel và báo cáo in. Để trống để xóa."><Textarea name="note" rows={6} /></FormField>
      </Form>
    </Dialog>
  );
}

export function StepEditDialog({ step, onClose }: { step: BidStep; onClose: () => void }) {
  const run = useCommand();
  const form = useZodForm(stepEditSchema, { defaultValues: { name: step.name, deadline: step.deadline } });
  const submit = async (v: { name: string; deadline: IsoDate }) => {
    if (await run('bidding.steps.update', { id: step.id, version: step.version, ...v }, { success: 'Đã cập nhật công việc' })) onClose();
  };
  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} icon="pencil" size="md" title="Cập nhật công việc"
      footer={footer(onClose, 'Lưu', () => void form.handleSubmit(submit)(), form.formState.isSubmitting)}>
      <Form form={form} onSubmit={submit} className="space-y-4">
        <FormField label="Tên công việc" name="name" required><TextInput name="name" /></FormField>
        <FormField label="Hạn chót" name="deadline" required hint="Đổi hạn chót sẽ dời lịch các bước chưa xong phía sau theo định mức của từng bước.">
          <DateInput name="deadline" showHolidays />
        </FormField>
      </Form>
    </Dialog>
  );
}

export function CompleteStepDialog({ step, pkg, onClose }: { step: BidStep; pkg: BidPackage; onClose: () => void }) {
  const run = useCommand();
  const toast = useToast();
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [pdfUrlInput, setPdfUrlInput] = useState('');
  const [pdfNameInput, setPdfNameInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    let pdfLink: { name: string; url: SafeUrl } | undefined;

    if (pickedFile) {
      setBusy(true);
      try {
        const uploaded = await uploadNasFile(pickedFile, 'dauthau');
        const safe = parseBidResourceUrl(uploaded.url);
        if (!safe || !isPdfLink({ name: uploaded.name, url: safe })) {
          setError('Tệp tải lên phải là định dạng .pdf.');
          setBusy(false);
          return;
        }
        pdfLink = { name: uploaded.name, url: safe };
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Không tải được tệp PDF lên NAS.');
        setBusy(false);
        return;
      }
    } else if (pdfUrlInput.trim()) {
      const safe = parseBidResourceUrl(pdfUrlInput.trim());
      if (!safe) {
        setError('Đường dẫn tài liệu không hợp lệ.');
        return;
      }
      const candidateName = pdfNameInput.trim() || `${fileNameStem(step.name, 40)}.pdf`;
      if (!isPdfLink({ name: candidateName, url: safe })) {
        setError('Liên kết đính kèm bắt buộc phải là tệp PDF (.pdf).');
        return;
      }
      pdfLink = { name: candidateName, url: safe };
    } else {
      setError('Vui lòng chọn tệp PDF bản scan đã ký duyệt hoặc nhập đường dẫn PDF.');
      return;
    }

    setBusy(true);
    const saved = await run(
      'bidding.steps.setCompleted',
      { id: step.id, version: step.version, completed: true, pdfLink },
      { success: 'Đã đính kèm PDF và hoàn thành bước' },
    );
    setBusy(false);
    if (saved) onClose();
    else toast.error('Không thể hoàn thành bước. Vui lòng kiểm tra lại.');
  };

  return (
    <Dialog
      open
      onClose={onClose}
      icon="check"
      size="md"
      title="Đính kèm bản scan PDF để hoàn thành bước"
      subtitle={`${pkg.name} — ${step.name}`}
      footer={footer(onClose, 'Tải lên & Hoàn thành bước', () => void submit(), busy)}
    >
      <div className="space-y-4">
        <Alert tone="info">
          Bước này có biểu mẫu quy định ({step.templateForm?.name}). Vui lòng tải lên bản scan PDF đã ký duyệt để hoàn thành.
        </Alert>
        <div>
          <p className="mb-1.5 text-xs text-ink-muted">Định dạng bắt buộc: tệp .pdf bản scan đã ký duyệt (tối đa 25 MB).</p>
          <FileInput
            name="complete-step-pdf"
            accept=".pdf,application/pdf"
            maxBytes={MAX_UPLOAD_BYTES}
            label="Chọn bản scan PDF đã ký duyệt"
            onChange={(file) => {
              setPickedFile(file);
              setError(null);
            }}
          />
        </div>
        <div className="space-y-2 border-t border-line pt-3">
          <p className="text-xs font-medium text-ink-2">Hoặc dán đường dẫn tệp PDF đã lưu sẵn:</p>
          <div>
            <label htmlFor={`complete-pdf-name-${step.id}`} className="sr-only">Tên văn bản PDF</label>
            <input
              id={`complete-pdf-name-${step.id}`}
              type="text"
              value={pdfNameInput}
              onChange={(e) => setPdfNameInput(e.target.value)}
              placeholder="Tên văn bản (vd: Quyet_dinh_phe_duyet.pdf)"
              className="h-touch w-full rounded-control border border-control-border bg-surface px-3 text-sm text-ink placeholder:text-ink-muted"
            />
          </div>
          <div>
            <label htmlFor={`complete-pdf-url-${step.id}`} className="sr-only">Đường dẫn tệp PDF</label>
            <input
              id={`complete-pdf-url-${step.id}`}
              type="url"
              value={pdfUrlInput}
              onChange={(e) => setPdfUrlInput(e.target.value)}
              placeholder="https://… hoặc /api/storage/files/dauthau/….pdf"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="h-touch w-full rounded-control border border-control-border bg-surface px-3 text-sm text-ink placeholder:text-ink-muted"
            />
          </div>
        </div>
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    </Dialog>
  );
}

const linksSchema = z.object({ links: z.array(z.object({ name: z.string(), url: z.string() })) });
export function LinksDialog({ step, onClose }: { step: BidStep; onClose: () => void }) {
  const run = useCommand();
  const toast = useToast();
  const form = useZodForm(linksSchema, { defaultValues: { links: step.links.length > 0 ? step.links.map((l) => ({ ...l })) : [{ name: '', url: '' }] } });
  const rows = useFieldArray({ control: form.control, name: 'links' });
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadNasFile(file, 'dauthau');
      const current = form.getValues('links');
      if (current.length === 1 && !current[0]?.name && !current[0]?.url) {
        rows.replace([{ name: uploaded.name, url: uploaded.url }]);
      } else {
        rows.append({ name: uploaded.name, url: uploaded.url });
      }
      toast.success(`Đã tải lên NAS: ${uploaded.name}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tải được tệp lên NAS.');
    } finally {
      setUploading(false);
    }
  };

  const submit = async ({ links }: z.output<typeof linksSchema>) => {
    const clean = links.filter((l) => l.url.trim() !== '').map((l) => ({ name: l.name.trim() || l.url.replace(/^https?:\/\//, '').slice(0, 60), url: l.url.trim() as SafeUrl }));
    setError(null);
    if (await run('bidding.steps.setLinks', { id: step.id, version: step.version, links: clean }, { success: 'Đã lưu tài liệu đính kèm' })) onClose();
    else setError('Kiểm tra lại đường dẫn: chỉ nhận http(s) hoặc tệp lưu trên NAS.');
  };
  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} icon="paperclip" size="lg" title="Tài liệu đính kèm" subtitle={step.name}
      footer={footer(onClose, 'Lưu tài liệu', () => void form.handleSubmit(submit)(), form.formState.isSubmitting || uploading)}>
      <Form form={form} onSubmit={submit} className="space-y-4">
        <div className="rounded-card border border-line bg-surface-2 p-3">
          <p className="mb-1.5 text-xs text-ink-muted">
            Tải tệp trực tiếp lên NAS (.pdf, .docx, .xlsx, .png, .jpg, .zip — tối đa 25 MB) hoặc nhập đường dẫn bên dưới.
          </p>
          <FileInput
            name="upload-step-attachment"
            accept=".pdf,.docx,.doc,.xlsx,.xls,.png,.jpg,.jpeg,.zip"
            maxBytes={MAX_UPLOAD_BYTES}
            disabled={uploading}
            label="Tải tệp đính kèm lên NAS"
            onChange={(file) => void handleUpload(file)}
          />
        </div>
        {rows.fields.map((f, i) => (
          <div key={f.id} className="flex items-start gap-2">
            <div className="w-2/5"><FormField label={`Tên tài liệu ${i + 1}`} name={`links.${i}.name`}><TextInput name={`links.${i}.name`} placeholder="Tờ trình đã ký.pdf" /></FormField></div>
            <div className="min-w-0 flex-1"><FormField label="Đường dẫn" name={`links.${i}.url`}><TextInput name={`links.${i}.url`} type="url" placeholder="https://… hoặc /api/storage/files/…" /></FormField></div>
            <div className="pt-6"><IconButton icon="x" label={`Bỏ tài liệu ${i + 1}`} onClick={() => rows.remove(i)} /></div>
          </div>
        ))}
        <Button type="button" variant="ghost" icon="plus" onClick={() => rows.append({ name: '', url: '' })}>Thêm dòng liên kết</Button>
        {error && <Alert tone="danger">{error}</Alert>}
      </Form>
    </Dialog>
  );
}

export function SubTasksDialog({ step, canEdit, canComplete, onClose }: { step: BidStep; canEdit: boolean; canComplete: boolean; onClose: () => void }) {
  const run = useCommand();
  const [items, setItems] = useState<SubTask[]>(step.subTasks.map((s) => ({ ...s })));
  const form = useZodForm(z.object({ name: z.string().trim().max(300) }), { defaultValues: { name: '' } });
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(items) !== JSON.stringify(step.subTasks);
  const add = ({ name }: { name: string }) => {
    if (!name) return;
    setItems((x) => [...x, { id: newId<'SubTask'>(), name, done: false }]);
    form.reset({ name: '' });
  };
  const save = async () => {
    setBusy(true);
    const ok = await run('bidding.steps.setSubTasks', { id: step.id, version: step.version, subTasks: items }, { success: 'Đã lưu việc nhỏ' });
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog open onClose={onClose} dirty={dirty} icon="list-check" size="md" title="Việc nhỏ" subtitle={step.name}
      footer={canEdit ? footer(onClose, 'Lưu việc nhỏ', () => void save(), busy) : <Button variant="secondary" onClick={onClose}>Đóng</Button>}>
      <div className="space-y-3">
        {items.length === 0 && <p className="text-sm text-ink-muted">Chưa có việc nhỏ nào.</p>}
        <ul className="space-y-1">
          {items.map((s, i) => (
            <li key={s.id} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Checkbox name={`sub-${s.id}`} label={s.name} checked={s.done} dim disabled={!canEdit || (!canComplete && !s.done)} onChange={(done) => setItems((x) => x.map((y, k) => (k === i ? { ...y, done } : y)))} />
              </div>
              {canEdit && <IconButton icon="trash" label={`Xóa việc nhỏ ${s.name}`} onClick={() => setItems((x) => x.filter((_, k) => k !== i))} />}
            </li>
          ))}
        </ul>
        {canEdit && (
          <Form form={form} onSubmit={add} className="flex items-end gap-2">
            <div className="min-w-0 flex-1"><FormField label="Thêm việc nhỏ" name="name"><TextInput name="name" placeholder="Nội dung việc" /></FormField></div>
            <Button type="submit" variant="secondary" icon="plus">Thêm</Button>
          </Form>
        )}
      </div>
    </Dialog>
  );
}

const formUrlSchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên biểu mẫu').max(160),
  url: z.string().trim().refine((v) => parseBidResourceUrl(v) !== null, 'Đường dẫn không hợp lệ'),
});

/** Download the shared template or smart-filled Word document with quick-copy metadata. */
export function TemplateFormDialog({
  step,
  pkg,
  mission,
  eventName = null,
  canManageTemplates = false,
  today,
  onClose,
}: {
  step: BidStep;
  pkg: BidPackage;
  mission?: Mission | null;
  eventName?: string | null;
  canManageTemplates?: boolean;
  today: IsoDate;
  onClose: () => void;
}) {
  const run = useCommand();
  const settings = useSettings();
  const toast = useToast();
  const tf = step.templateForm;
  const download = tf ? templateDownloadUrl(tf.url) : null;
  const canSmartFill = isDocxTemplateForm(tf);
  const [filling, setFilling] = useState(false);
  const [uploading, setUploading] = useState(false);

  const vars = buildPackageTemplateVariables({ mission, pkg, step, eventName, settings, todayIso: today });
  const editForm = useZodForm(formUrlSchema, {
    defaultValues: { name: tf?.name ?? '', url: tf?.url ?? '' },
  });

  const handleSmartDownload = async () => {
    if (!tf || !download) return;
    setFilling(true);
    try {
      const res = await fetch(download, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      const filled = await fillDocxArrayBuffer(buf, vars);
      const baseName = fileNameStem(tf.name.replace(/\.docx$/i, ''), 30);
      const pkgStem = fileNameStem(pkg.name, 36);
      const blobCopy = new Uint8Array(filled);
      downloadBlob(new Blob([blobCopy], { type: DOCX_MIME }), `${baseName}_${pkgStem}.docx`);
      toast.success('Đã tạo và tải biểu mẫu Word đã điền sẵn thông tin');
    } catch {
      toast.error('Không thể tự điền biểu mẫu trực tiếp, hãy thử tải biểu mẫu gốc.');
    } finally {
      setFilling(false);
    }
  };

  const handleUploadTemplate = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadNasFile(file, 'dauthau');
      const safe = parseBidResourceUrl(uploaded.url);
      if (!safe) {
        toast.error('Đường dẫn tệp không hợp lệ.');
        return;
      }
      const saved = await run(
        'bidding.steps.setTemplateForm',
        { id: step.id, version: step.version, form: { name: uploaded.name, url: safe } },
        { success: 'Đã gắn biểu mẫu Word mới cho công đoạn' },
      );
      if (saved) onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Không tải được biểu mẫu lên NAS.');
    } finally {
      setUploading(false);
    }
  };

  const saveTemplateUrl = async (values: z.output<typeof formUrlSchema>) => {
    const safe = parseBidResourceUrl(values.url);
    if (!safe) return;
    const saved = await run(
      'bidding.steps.setTemplateForm',
      { id: step.id, version: step.version, form: { name: values.name, url: safe } },
      { success: 'Đã lưu biểu mẫu công đoạn' },
    );
    if (saved) onClose();
  };

  const removeTemplate = async () => {
    const saved = await run(
      'bidding.steps.setTemplateForm',
      { id: step.id, version: step.version, form: null },
      { success: 'Đã gỡ biểu mẫu khỏi bước' },
    );
    if (saved) onClose();
  };

  return (
    <Dialog open onClose={onClose} icon="file-text" size="xl" title="Biểu mẫu công đoạn" subtitle={step.name} footer={<Button variant="secondary" onClick={onClose}>Đóng</Button>}>
      <div className="space-y-5">
        {tf ? (
          <section className="rounded-card border border-line bg-surface-2 p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-ink">
              <Icon name="file-text" size={16} className="text-link" />
              {tf.name}
            </p>
            <p className="mt-1 break-all font-mono text-xs text-ink-muted">{tf.url}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {canSmartFill && (
                <Button type="button" icon="file-text" loading={filling} onClick={() => void handleSmartDownload()}>
                  Tải biểu mẫu điền sẵn (.docx)
                </Button>
              )}
              {download && (
                <Button variant={canSmartFill ? 'secondary' : 'primary'} icon="download" href={download} newTab>
                  Tải biểu mẫu gốc
                </Button>
              )}
            </div>
          </section>
        ) : (
          <Alert tone="info">Công đoạn này chưa có biểu mẫu chuẩn.</Alert>
        )}

        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">Sao chép nhanh thông tin gói thầu</h3>
            <span className="text-xs text-ink-muted">Bấm vào từng ô để sao chép</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {QUICK_COPY_FIELDS.map((item) => {
              const val = vars[item.key] ?? '';
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => void copyText(val, item.label, toast)}
                  className={item.full
                    ? 'flex items-center justify-between gap-2 rounded-control border border-line bg-surface p-2.5 text-left hover:bg-selected sm:col-span-2'
                    : 'flex items-center justify-between gap-2 rounded-control border border-line bg-surface p-2.5 text-left hover:bg-selected'}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-medium text-ink-muted">{item.label}</span>
                    <span className="block truncate text-xs font-medium text-ink">{val}</span>
                  </span>
                  <Icon name="copy" size={14} className="shrink-0 text-ink-muted" />
                </button>
              );
            })}
          </div>
        </section>

        {canManageTemplates && (
          <section className="space-y-4 rounded-card border border-line bg-surface-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Quản trị biểu mẫu bước này</h3>
              {tf && (
                <Button type="button" variant="ghost" icon="trash" onClick={() => void removeTemplate()}>
                  Gỡ biểu mẫu
                </Button>
              )}
            </div>
            <div>
              <p className="mb-1.5 text-xs text-ink-muted">Định dạng hỗ trợ: tệp Microsoft Word .docx (tối đa 25 MB), tự động hỗ trợ điền biến.</p>
              <FileInput
                name="upload-step-template"
                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                maxBytes={MAX_UPLOAD_BYTES}
                disabled={uploading}
                label="Tải biểu mẫu Word mới lên NAS"
                onChange={(file) => void handleUploadTemplate(file)}
              />
            </div>
            <Form form={editForm} onSubmit={saveTemplateUrl} className="grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-4"><FormField label="Tên biểu mẫu" name="name" required><TextInput name="name" placeholder="BM01A.docx" /></FormField></div>
              <div className="sm:col-span-6"><FormField label="Đường dẫn biểu mẫu" name="url" required><TextInput name="url" type="url" placeholder="https://… hoặc ./bieu_mau_goc/…" /></FormField></div>
              <div className="flex items-end sm:col-span-2"><Button type="submit" variant="secondary" loading={editForm.formState.isSubmitting}>Lưu URL</Button></div>
            </Form>
            <details className="rounded-control border border-line bg-surface p-3">
              <summary className="cursor-pointer text-xs font-semibold text-ink">Từ điển 22 mã biến trộn tự động trong file Word (.docx)</summary>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {STEP_TEMPLATE_VAR_DEFS.map((def) => {
                  const token = `{{${def.key}}}`;
                  return (
                    <button
                      key={def.key}
                      type="button"
                      onClick={() => void copyText(token, token, toast)}
                      className="flex items-center justify-between gap-2 rounded-control border border-line bg-surface-2 px-2.5 py-1.5 text-left hover:bg-selected"
                    >
                      <span className="min-w-0">
                        <code className="block truncate text-xs font-semibold text-link">{token}</code>
                        <span className="block truncate text-xs text-ink-muted">{def.label}</span>
                      </span>
                      <Icon name="copy" size={12} className="shrink-0 text-ink-muted" />
                    </button>
                  );
                })}
              </div>
            </details>
          </section>
        )}
      </div>
    </Dialog>
  );
}

export function ActivityDialog({ pkg, onClose }: { pkg: BidPackage; onClose: () => void }) {
  const run = useCommand();
  const [items, setItems] = useState<ReadonlyArray<Activity> | null>(null);
  useEffect(() => {
    let live = true;
    void run('bidding.packages.activity', { id: pkg.id }, { undoable: false, refresh: false }).then((r) => live && setItems(r ?? []));
    return () => { live = false; };
  }, [pkg.id, run]);
  return (
    <Dialog open onClose={onClose} icon="clock" size="lg" title="Nhật ký gói thầu" subtitle={pkg.name} footer={<Button variant="secondary" onClick={onClose}>Đóng</Button>}>
      {items === null ? (
        <p role="status" className="text-sm text-ink-muted">Đang tải nhật ký…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-ink-muted">Chưa có thao tác nào.</p>
      ) : (
        <ol className="space-y-3">
          {items.map((a) => (
            <li key={a.id} className="flex gap-3 text-sm">
              <span className="w-32 shrink-0 tabular-nums text-xs text-ink-muted">{formatVNTime(a.at, { withDate: true })}</span>
              <span className="min-w-0 text-ink"><span className="font-medium">{a.byName}</span>: {a.text}</span>
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}

export function DayNorm({ step }: { step: Pick<BidStep, 'days' | 'dayType'> }) {
  return <span className="whitespace-nowrap"><Badge tone="slate">{step.days === 0 ? 'Cùng ngày' : `${step.days} ${DAY_TYPE[step.dayType].short}`}</Badge></span>;
}

export type { StepId };
