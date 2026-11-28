'use client';

import { useEffect } from 'react';
import { useWatch } from 'react-hook-form';
import { Button, Checkbox, Dialog, EmptyState, Form, FormField, IconButton, NumberInput, Select, Textarea, TextInput, useDialogs, useZodForm } from '@/components/ui';
import { useCalendar } from '@/core/auth';
import { newId } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { formatVNDate } from '@/core/dates';
import { DEPARTMENTS } from '@/core/vocab';
import { resolveTemplateKey, templateKeyOptions } from '@/features/templates';
import type { SceEvent, Step, TaskGroup } from '../contract';
import type { Officer, PlanScreenData } from './plan-context';
import { deadlineOf, offsetLabel } from '../domain/schedule';
import { groupFields, groupNoteFields, linkFields, stepDraftSchema, subTaskFields, type GroupDraft, type StepDraft } from '../domain/schemas';

const PHASE_OPTIONS = [
  { value: 'before' as const, label: 'Trước sự kiện' },
  { value: 'dday' as const, label: 'Trong ngày diễn ra' },
  { value: 'after' as const, label: 'Sau sự kiện' },
];
const DAY_TYPE_OPTIONS = [
  { value: 'workday' as const, label: 'Ngày làm việc (trừ T7, CN, ngày lễ)' },
  { value: 'calendar' as const, label: 'Ngày lịch (liên tục)' },
];

/**
 * The forms a step can be attached to. A legacy key opens on the form it maps to; a key the library does not know (or a
 * custom template that was deleted) stays as its own option, so opening the dialog and saving never blanks it silently.
 */
function templateChoices(catalog: PlanScreenData['templates'], key: string) {
  // By title, as the task list shows it; the code is a developer key (templateKeyOptions prefixes it).
  const options = templateKeyOptions(catalog).map((o) => {
    const t = catalog.find((x) => x.id === o.value);
    return { value: o.value, label: t ? (t.origin === 'custom' ? `Tùy chỉnh: ${t.title}` : t.title) : o.label };
  });
  const current = resolveTemplateKey(key, catalog) ?? key;
  const known = current === '' || options.some((o) => o.value === current);
  return { current, options: known ? options : [...options, { value: current, label: `Mã cũ, chưa gắn biểu mẫu: ${current}` }] };
}

/**
 * The accounts of the event's lead and supporting departments, by name. The step's current account stays an option even
 * when the actor cannot list it (another department's, locked since), so saving never drops it silently.
 */
function officerChoices(officers: ReadonlyArray<Officer>, event: SceEvent, step: Step | undefined) {
  const departments = new Set([event.department, ...event.supportingDepartments]);
  const shortName = (d: string) => DEPARTMENTS.find((x) => x.name === d)?.shortName ?? d;
  const options = officers.filter((o) => departments.has(o.department)).map((o) => ({ value: o.id as string, label: `${o.name} (${shortName(o.department)})` }));
  if (step?.assigneeUserId && !options.some((o) => o.value === step.assigneeUserId)) options.unshift({ value: step.assigneeUserId, label: step.assignee || 'Cán bộ hiện tại' });
  return options;
}

/** `officers` is null when the actor may not choose the step's account (a chuyên viên): the field then only shows it. */
export function StepDialog({ event, group, step, nextSort, templates: catalog, officers, onClose }: {
  event: SceEvent; group: TaskGroup; step?: Step; nextSort: number; templates: PlanScreenData['templates']; officers: ReadonlyArray<Officer> | null; onClose: () => void;
}) {
  const run = useCommand();
  const cal = useCalendar();
  const templates = templateChoices(catalog, step?.templateKey ?? '');
  const officerOptions = officers ? officerChoices(officers, event, step) : [];
  const form = useZodForm(stepDraftSchema, {
    defaultValues: step
      ? {
          name: step.name, requirement: step.requirement, targetPhase: step.targetPhase, offsetDays: step.offsetDays, dayType: step.dayType,
          assigneeUserId: step.assigneeUserId ?? '', assignee: step.assignee, templateKey: templates.current,
        }
      : { name: '', requirement: '', targetPhase: 'before', offsetDays: 5, dayType: 'workday', assigneeUserId: '', assignee: '', templateKey: '' },
  });
  const [phase, offset, dayType] = useWatch({ control: form.control, name: ['targetPhase', 'offsetDays', 'dayType'] });
  useEffect(() => {
    if (phase !== 'dday' && form.getValues('offsetDays') === 0) form.setValue('offsetDays', 3);
  }, [phase, form]);
  const timing = { targetPhase: phase ?? 'before', offsetDays: phase === 'dday' ? 0 : Number(offset) || 0, dayType: dayType ?? 'workday' };

  const submit = async (raw: StepDraft) => {
    // The server names an account's step after the profile. Unassigning clears the name; a step that never had an account keeps its text.
    const draft = raw.assigneeUserId !== null ? raw : { ...raw, assignee: step?.assigneeUserId ? '' : (step?.assignee ?? '') };
    const done = step
      ? await run('progress.updateStep', { eventId: event.id, stepId: step.id, version: step.version, patch: draft }, { success: `Đã cập nhật bước "${draft.name}"` })
      : await run('progress.createStep', {
          eventId: event.id, groupId: group.id,
          step: { ...draft, id: newId<'Step'>(), subTasks: [], links: [], sort: nextSort, done: false },
        }, { success: `Đã thêm bước "${draft.name}"` });
    if (done) onClose();
  };

  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} size="lg" icon="pencil" accent="blue"
      title={step ? 'Sửa bước việc' : 'Thêm bước việc'} subtitle={group.name}>
      <Form form={form} onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <FormField label="Tên bước việc" name="name" required><TextInput name="name" /></FormField>
        </div>
        <div className="sm:col-span-2">
          <FormField label="Yêu cầu theo quy trình SCE" name="requirement"><Textarea name="requirement" rows={3} /></FormField>
        </div>
        <FormField label="Giai đoạn" name="targetPhase"><Select name="targetPhase" options={PHASE_OPTIONS} /></FormField>
        {phase !== 'dday' ? (
          <FormField label="Số ngày so với ngày diễn ra" name="offsetDays" suffix={phase === 'after' ? 'ngày sau T0' : 'ngày trước T0'}>
            <NumberInput name="offsetDays" min={0} max={365} />
          </FormField>
        ) : (
          <p className="self-end pb-3 text-sm text-ink-2">Hạn chót là ngày diễn ra (T0).</p>
        )}
        {phase !== 'dday' && (
          <FormField label="Cách tính ngày" name="dayType"><Select name="dayType" options={DAY_TYPE_OPTIONS} /></FormField>
        )}
        {officers ? (
          <FormField label="Cán bộ phụ trách" name="assigneeUserId" hint="Chuyên viên chỉ thấy sự kiện có bước được giao cho mình và chỉ đánh dấu hoàn thành bước đó">
            <Select name="assigneeUserId" placeholder="Chưa giao" options={officerOptions} />
          </FormField>
        ) : (
          <div className="self-end pb-3 text-sm">
            <span className="text-ink-2">Cán bộ phụ trách: </span>
            <span className={step?.assignee ? 'text-ink' : 'text-ink-muted'}>{step?.assignee || 'Chưa giao'}</span>
          </div>
        )}
        <FormField label="Biểu mẫu liên kết" name="templateKey" hint="Biểu mẫu trong kho biểu mẫu mà bước này dùng">
          <Select name="templateKey" options={templates.options} placeholder="Chưa gắn biểu mẫu" />
        </FormField>
        <p className="text-sm text-ink-2 sm:col-span-2" aria-live="polite">
          Hạn chót: <strong>{formatVNDate(deadlineOf(cal, event.eventDate, timing), { weekday: true })}</strong> · {offsetLabel(timing)}
        </p>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="check" loading={form.formState.isSubmitting}>Lưu bước việc</Button>
        </div>
      </Form>
    </Dialog>
  );
}

export function SubTasksDialog({ event, step, canWrite, onClose }: { event: SceEvent; step: Step; canWrite: boolean; onClose: () => void }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const form = useZodForm(subTaskFields, { defaultValues: { name: '' } });
  const target = { eventId: event.id, stepId: step.id };
  const add = async ({ name }: { name: string }) => {
    if (await run('progress.addSubTask', { ...target, subTask: { id: newId(), name, completed: false } })) form.reset({ name: '' });
  };
  const remove = async (id: string, name: string) => {
    if (await dialogs.confirm({ title: 'Xóa việc nhỏ?', text: `Xóa "${name}" khỏi bước "${step.name}".`, confirmLabel: 'Xóa', cancelLabel: 'Hủy', tone: 'danger' })) {
      await run('progress.removeSubTask', { ...target, subTaskId: id }, { success: 'Đã xóa việc nhỏ' });
    }
  };
  const done = step.subTasks.filter((t) => t.completed).length;
  return (
    <Dialog open onClose={onClose} title="Việc nhỏ" subtitle={step.name} icon="check" accent="emerald" size="lg"
      footer={<Button variant="secondary" onClick={onClose}>Đóng</Button>}>
      {canWrite && (
        <Form form={form} onSubmit={add} className="mb-4 flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <FormField label="Thêm việc nhỏ" name="name"><TextInput name="name" placeholder="Tên việc nhỏ cần làm" /></FormField>
          </div>
          <Button type="submit" icon="plus">Thêm</Button>
        </Form>
      )}
      <p className="mb-1 text-xs font-semibold text-ink-muted">Đã xong {done}/{step.subTasks.length}. Xong hết việc nhỏ không tự đánh dấu xong bước việc.</p>
      {step.subTasks.length === 0 ? (
        <EmptyState icon="check" title="Chưa có việc nhỏ nào." text={canWrite ? 'Hãy thêm vào bên trên.' : undefined} />
      ) : (
        <ul className="divide-y divide-line">
          {step.subTasks.map((t) => (
            <li key={t.id} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Checkbox name={`subtask-${t.id}`} checked={t.completed} dim label={t.name} disabled={!canWrite}
                  onChange={(v) => void run('progress.setSubTaskDone', { ...target, subTaskId: t.id, done: v })} />
              </div>
              {canWrite && <IconButton icon="trash" tone="rose" label={`Xóa việc nhỏ "${t.name}"`} onClick={() => void remove(t.id, t.name)} />}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

export function LinksDialog({ event, step, canWrite, onClose }: { event: SceEvent; step: Step; canWrite: boolean; onClose: () => void }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const form = useZodForm(linkFields, { defaultValues: { name: '', url: '' } });
  const target = { eventId: event.id, stepId: step.id };
  const add = async (link: { name: string; url: Step['links'][number]['url'] }) => {
    if (await run('progress.addLink', { ...target, link: { ...link, id: newId() } }, { success: 'Đã thêm liên kết' })) form.reset({ name: '', url: '' });
  };
  const remove = async (id: string, name: string) => {
    if (await dialogs.confirm({ title: 'Xóa liên kết?', text: `Gỡ "${name}" khỏi bước "${step.name}". Tệp gốc không bị xóa.`, confirmLabel: 'Xóa', cancelLabel: 'Hủy', tone: 'danger' })) {
      await run('progress.removeLink', { ...target, linkId: id }, { success: 'Đã xóa liên kết' });
    }
  };
  return (
    <Dialog open onClose={onClose} title="Tài liệu đính kèm" subtitle={step.name} icon="file-text" accent="indigo" size="lg"
      footer={<Button variant="secondary" onClick={onClose}>Đóng</Button>}>
      {canWrite && (
        <Form form={form} onSubmit={add} className="mb-4 grid gap-3">
          <FormField label="Tên tài liệu" name="name"><TextInput name="name" placeholder="Ví dụ: Danh sách khách mời VIP.xlsx" /></FormField>
          <FormField label="Đường dẫn URL" name="url" hint="Google Drive, Docs, trang web... chỉ nhận http:// hoặc https://">
            <TextInput name="url" type="url" placeholder="https://" />
          </FormField>
          <div className="flex justify-end"><Button type="submit" icon="plus">Thêm</Button></div>
        </Form>
      )}
      {step.links.length === 0 ? (
        <EmptyState icon="file-text" title="Chưa có liên kết hoặc tài liệu đính kèm nào." />
      ) : (
        <ul className="divide-y divide-line">
          {step.links.map((l) => (
            <li key={l.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-semibold text-link underline-offset-2 hover:underline">{l.name}</a>
                <p className="truncate text-xs text-ink-muted">{l.url}</p>
              </div>
              {canWrite && <IconButton icon="trash" tone="rose" label={`Xóa liên kết "${l.name}"`} onClick={() => void remove(l.id, l.name)} />}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

export function NoteDialog({ event, group, onClose }: { event: SceEvent; group: TaskGroup; onClose: () => void }) {
  const run = useCommand();
  const form = useZodForm(groupNoteFields, { defaultValues: { note: group.note } });
  const save = async (note: string, success: string) => {
    if (await run('progress.setGroupNote', { eventId: event.id, groupId: group.id, note }, { success })) onClose();
  };
  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} title="Ghi chú nhanh của nhóm việc" subtitle={`${group.name} (${event.name})`} icon="pencil" accent="amber">
      <Form form={form} onSubmit={({ note }) => save(note, 'Đã lưu ghi chú nhóm')} className="grid gap-4">
        <FormField label="Nội dung ghi chú" name="note" required>
          <Textarea name="note" rows={4} placeholder="Nhập các chỉ đạo gấp, số điện thoại đầu mối hoặc lưu ý kiểm tra..." />
        </FormField>
        <div className="flex flex-wrap items-center gap-2">
          {group.note && <Button variant="danger" icon="trash" onClick={() => void save('', 'Đã xóa ghi chú nhóm')}>Xóa ghi chú</Button>}
          <span className="flex-1" />
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="check">Lưu ghi chú</Button>
        </div>
      </Form>
    </Dialog>
  );
}

const GROUP_PHASE_OPTIONS = [
  { value: 'phase_prepare' as const, label: 'Giai đoạn I: Chuẩn bị trước sự kiện' },
  { value: 'phase_dday' as const, label: 'Giai đoạn II: Ngày diễn ra và sau sự kiện' },
];

export function GroupDialog({ event, group, phase, nextSort, onClose }: { event: SceEvent; group?: TaskGroup; phase: TaskGroup['phase']; nextSort: number; onClose: () => void }) {
  const run = useCommand();
  const form = useZodForm(groupFields, { defaultValues: group ? { phase: group.phase, name: group.name, leadPerson: group.leadPerson, note: group.note } : { phase, name: '', leadPerson: '', note: '' } });
  const submit = async (draft: GroupDraft) => {
    const done = group
      ? await run('progress.updateGroup', { eventId: event.id, groupId: group.id, version: group.version, patch: draft }, { success: `Đã cập nhật nhóm "${draft.name}"` })
      : await run('progress.createGroups', { eventId: event.id, groups: [{ ...draft, id: newId<'TaskGroup'>(), sort: nextSort, steps: [] }] }, { success: `Đã thêm nhóm "${draft.name}"` });
    if (done) onClose();
  };
  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} title={group ? 'Sửa nhóm việc' : 'Thêm nhóm việc'} subtitle={event.name} icon="plus" accent="blue">
      <Form form={form} onSubmit={submit} className="grid gap-4">
        <FormField label="Tên nhóm việc" name="name" required><TextInput name="name" placeholder="Ví dụ: Nhóm 7: Hậu cần bổ sung" /></FormField>
        <FormField label="Giai đoạn" name="phase"><Select name="phase" options={GROUP_PHASE_OPTIONS} /></FormField>
        <FormField label="Phụ trách nhóm" name="leadPerson"><TextInput name="leadPerson" placeholder="Ví dụ: Đ/c phụ trách Hậu cần" /></FormField>
        <FormField label="Ghi chú" name="note"><Textarea name="note" /></FormField>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="check">Lưu nhóm việc</Button>
        </div>
      </Form>
    </Dialog>
  );
}
