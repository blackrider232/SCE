'use client';

import { useEffect, useMemo, useState } from 'react';
import { useWatch } from 'react-hook-form';
import {
  Alert, Badge, Button, Dialog, EmptyState, Form, FormField, Icon, IconButton, NumberInput, RowMenu, Select, Textarea, TextInput,
  cn, useToast, useZodForm, type RowMenuItem,
} from '@/components/ui';
import { useAppContext, useCalendar } from '@/core/auth';
import { newId, type GroupId, type StepId, type UserId } from '@/core/brand';
import { formatVNDate } from '@/core/dates';
import type { SystemSettings } from '@/core/settings';
import { DEPARTMENTS } from '@/core/vocab';
import { resolveTemplateKey, templateKeyOptions } from '@/features/templates';
import type { EventDraft, SubTask } from '../contract';
import { instantiateTemplate } from '../domain/instantiate';
import { isBiddingTaskGroup } from '../domain/plan-filter';
import { deadlineOf, offsetLabel } from '../domain/schedule';
import {
  groupFields, stepDraftSchema, subTaskFields,
  type GroupDraft, type GroupInput, type StepDraft, type StepInput,
} from '../domain/schemas';
import type { Officer, PlanScreenData } from './plan-context';

const CUSTOM_LEAD = '__custom__';
const OFFICER_PREFIX = 'officer:';

const PHASES = [
  { id: 'phase_prepare' as const, title: 'Giai đoạn I: Chuẩn bị trước sự kiện' },
  { id: 'phase_dday' as const, title: 'Giai đoạn II: Ngày diễn ra và sau sự kiện' },
];

const GROUP_PHASE_OPTIONS = [
  { value: 'phase_prepare' as const, label: 'Giai đoạn I: Chuẩn bị trước sự kiện' },
  { value: 'phase_dday' as const, label: 'Giai đoạn II: Ngày diễn ra và sau sự kiện' },
];

const STEP_PHASE_OPTIONS = [
  { value: 'before' as const, label: 'Trước sự kiện' },
  { value: 'dday' as const, label: 'Trong ngày diễn ra' },
  { value: 'after' as const, label: 'Sau sự kiện' },
];

const DAY_TYPE_OPTIONS = [
  { value: 'workday' as const, label: 'Ngày làm việc (trừ T7, CN, ngày lễ)' },
  { value: 'calendar' as const, label: 'Ngày lịch (liên tục)' },
];

export interface DraftPlanValidation {
  valid: boolean;
  groupCount: number;
  stepCount: number;
  emptyGroupIds: GroupId[];
  unassignedGroupIds: GroupId[];
  unassignedStepIds: StepId[];
}

/**
 * Turns the SCE template into editable draft groups for Step 2 with ALL placeholder leads cleared so the creator
 * explicitly assigns every group and every task before the event can be created.
 */
export function buildInitialDraftGroups(applyStandardTemplate: boolean, settings: SystemSettings): GroupInput[] {
  if (!applyStandardTemplate) return [];
  const raw = instantiateTemplate('hoi_nghi', { leadPerson: '', settings }, {
    group: () => newId<'TaskGroup'>(),
    step: () => newId<'Step'>(),
    subTask: () => newId(),
  });
  return raw.map((g) => ({
    ...g,
    leadPerson: '',
    steps: g.steps.map((s) => ({
      ...s,
      assigneeUserId: null,
      assignee: '',
    })),
  }));
}

export function validateDraftPlan(groups: ReadonlyArray<GroupInput>): DraftPlanValidation {
  const emptyGroupIds: GroupId[] = [];
  const unassignedGroupIds: GroupId[] = [];
  const unassignedStepIds: StepId[] = [];
  let stepCount = 0;

  for (const g of groups) {
    if (g.leadPerson.trim() === '') unassignedGroupIds.push(g.id);
    if (g.steps.length === 0 && !isBiddingTaskGroup(g)) emptyGroupIds.push(g.id);
    for (const s of g.steps) {
      stepCount += 1;
      if (s.assigneeUserId === null && s.assignee.trim() === '') {
        unassignedStepIds.push(s.id);
      }
    }
  }

  return {
    valid:
      groups.length > 0 &&
      (stepCount > 0 || groups.some(isBiddingTaskGroup)) &&
      emptyGroupIds.length === 0 &&
      unassignedGroupIds.length === 0 &&
      unassignedStepIds.length === 0,
    groupCount: groups.length,
    stepCount,
    emptyGroupIds,
    unassignedGroupIds,
    unassignedStepIds,
  };
}

function shortDepartmentName(dept: string): string {
  return DEPARTMENTS.find((d) => d.name === dept)?.shortName ?? dept;
}

function templateChoices(catalog: PlanScreenData['templates'], key: string) {
  const options = templateKeyOptions(catalog).map((o) => {
    const t = catalog.find((x) => x.id === o.value);
    return { value: o.value, label: t ? (t.origin === 'custom' ? `Tùy chỉnh: ${t.title}` : t.title) : o.label };
  });
  const current = resolveTemplateKey(key, catalog) ?? key;
  const known = current === '' || options.some((o) => o.value === current);
  return { current, options: known ? options : [...options, { value: current, label: `Mã cũ: ${current}` }] };
}

function LeadPicker({
  mode,
  label,
  assigneeUserId,
  assigneeName,
  officers,
  canAssign,
  invalid,
  onChange,
}: {
  mode: 'group' | 'step';
  label: string;
  assigneeUserId: UserId | null;
  assigneeName: string;
  officers: ReadonlyArray<Officer>;
  canAssign: boolean;
  invalid: boolean;
  onChange: (next: { assigneeUserId: UserId | null; assigneeName: string }) => void;
}) {
  const matchedOfficer = useMemo(() => {
    if (mode === 'step' && canAssign && assigneeUserId) {
      return officers.find((o) => o.id === assigneeUserId);
    }
    const trimmed = assigneeName.trim();
    return trimmed ? officers.find((o) => o.name === trimmed) : undefined;
  }, [assigneeName, assigneeUserId, canAssign, mode, officers]);

  const [forceCustom, setForceCustom] = useState(false);
  const showCustom = officers.length === 0 || forceCustom || (assigneeName.trim() !== '' && !matchedOfficer);

  const baseControl = cn(
    'h-9 w-full rounded-control border bg-surface px-2.5 text-xs text-ink transition-colors focus:outline-none focus:ring-2 focus:ring-line',
    invalid ? 'border-danger-ink' : 'border-control-border',
  );

  if (showCustom) {
    return (
      <div className="flex items-center gap-1">
        <input
          type="text"
          aria-label={label}
          value={assigneeName}
          placeholder="Nhập tên người chủ trì..."
          onChange={(e) => onChange({ assigneeUserId: null, assigneeName: e.target.value })}
          className={baseControl}
        />
        {officers.length > 0 && (
          <IconButton
            icon="users"
            label="Chọn từ danh sách cán bộ"
            onClick={() => {
              setForceCustom(false);
              onChange({ assigneeUserId: null, assigneeName: '' });
            }}
          />
        )}
      </div>
    );
  }

  const selectValue = matchedOfficer ? `${OFFICER_PREFIX}${matchedOfficer.id}` : '';
  return (
    <select
      aria-label={label}
      value={selectValue}
      onChange={(e) => {
        const val = e.target.value;
        if (val === CUSTOM_LEAD) {
          setForceCustom(true);
          onChange({ assigneeUserId: null, assigneeName: '' });
          return;
        }
        setForceCustom(false);
        if (!val) {
          onChange({ assigneeUserId: null, assigneeName: '' });
          return;
        }
        const id = val.slice(OFFICER_PREFIX.length) as UserId;
        const picked = officers.find((o) => o.id === id);
        if (!picked) return;
        onChange({
          assigneeUserId: mode === 'step' && canAssign ? picked.id : null,
          assigneeName: picked.name,
        });
      }}
      className={cn(baseControl, !selectValue && 'text-ink-muted')}
    >
      <option value="">— Chọn người chủ trì —</option>
      {officers.map((o) => (
        <option key={o.id} value={`${OFFICER_PREFIX}${o.id}`}>
          {`${o.name} (${shortDepartmentName(o.department)})`}
        </option>
      ))}
      <option value={CUSTOM_LEAD}>Nhập tên người chủ trì khác...</option>
    </select>
  );
}

function DraftGroupDialog({
  group,
  officers,
  onSave,
  onClose,
}: {
  group?: GroupInput;
  officers: ReadonlyArray<Officer>;
  onSave: (draft: GroupDraft) => void;
  onClose: () => void;
}) {
  const form = useZodForm(groupFields, {
    defaultValues: group
      ? { phase: group.phase, name: group.name, leadPerson: group.leadPerson, note: group.note }
      : { phase: 'phase_prepare', name: '', leadPerson: '', note: '' },
  });
  const currentLead = useWatch({ control: form.control, name: 'leadPerson' }) ?? '';

  return (
    <Dialog
      open
      onClose={onClose}
      dirty={form.formState.isDirty}
      title={group ? 'Sửa nhóm việc' : 'Thêm nhóm việc'}
      icon="plus"
    >
      <Form form={form} onSubmit={onSave} className="grid gap-4">
        <FormField label="Tên nhóm việc" name="name" required>
          <TextInput name="name" placeholder="Ví dụ: Nhóm 8: Hậu cần bổ sung" />
        </FormField>
        <FormField label="Giai đoạn" name="phase">
          <Select name="phase" options={GROUP_PHASE_OPTIONS} />
        </FormField>
        {officers.length > 0 && (
          <div className="space-y-1">
            <label htmlFor="draft-group-officer-pick" className="block text-xs font-medium text-ink-2">
              Chọn nhanh người chủ trì nhóm từ danh sách cán bộ
            </label>
            <select
              id="draft-group-officer-pick"
              value={officers.find((o) => o.name === currentLead.trim())?.id ?? ''}
              onChange={(e) => {
                const picked = officers.find((o) => o.id === e.target.value);
                if (picked) form.setValue('leadPerson', picked.name, { shouldDirty: true, shouldValidate: true });
              }}
              className="h-10 w-full rounded-control border border-control-border bg-surface px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-line"
            >
              <option value="">— Hoặc tự nhập tên bên dưới —</option>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>
                  {`${o.name} (${shortDepartmentName(o.department)})`}
                </option>
              ))}
            </select>
          </div>
        )}
        <FormField label="Người chủ trì nhóm" name="leadPerson" hint="Bắt buộc phân công trước khi tạo sự kiện (có thể điền trực tiếp ở danh sách ngoài).">
          <TextInput name="leadPerson" placeholder="Ví dụ: Nguyễn Văn A" />
        </FormField>
        <FormField label="Ghi chú" name="note">
          <Textarea name="note" rows={3} />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="check">Lưu nhóm việc</Button>
        </div>
      </Form>
    </Dialog>
  );
}

function DraftStepDialog({
  eventDate,
  groupName,
  step,
  officers,
  canAssign,
  templates: catalog,
  onSave,
  onClose,
}: {
  eventDate: EventDraft['eventDate'];
  groupName: string;
  step?: StepInput;
  officers: ReadonlyArray<Officer>;
  canAssign: boolean;
  templates: PlanScreenData['templates'];
  onSave: (next: Omit<StepInput, 'id' | 'sort' | 'done' | 'links'>) => void;
  onClose: () => void;
}) {
  const cal = useCalendar();
  const templates = templateChoices(catalog, step?.templateKey ?? '');
  const [subTasks, setSubTasks] = useState<SubTask[]>(() => (step ? [...step.subTasks] : []));
  const [newSubTaskName, setNewSubTaskName] = useState('');

  const form = useZodForm(stepDraftSchema, {
    defaultValues: step
      ? {
          name: step.name,
          requirement: step.requirement,
          targetPhase: step.targetPhase,
          offsetDays: step.offsetDays,
          dayType: step.dayType,
          assigneeUserId: step.assigneeUserId ?? '',
          assignee: step.assignee,
          templateKey: templates.current,
        }
      : {
          name: '',
          requirement: '',
          targetPhase: 'before',
          offsetDays: 5,
          dayType: 'workday',
          assigneeUserId: '',
          assignee: '',
          templateKey: '',
        },
  });

  const [phase, offset, dayType, pickedUserId] = useWatch({
    control: form.control,
    name: ['targetPhase', 'offsetDays', 'dayType', 'assigneeUserId'],
  });
  useEffect(() => {
    if (phase !== 'dday' && form.getValues('offsetDays') === 0) form.setValue('offsetDays', 3);
  }, [phase, form]);

  const timing = {
    targetPhase: phase ?? 'before',
    offsetDays: phase === 'dday' ? 0 : Number(offset) || 0,
    dayType: dayType ?? 'workday',
  };

  const addSubTaskItem = () => {
    const parsed = subTaskFields.safeParse({ name: newSubTaskName });
    if (!parsed.success) return;
    setSubTasks((prev) => [...prev, { id: newId(), name: parsed.data.name, completed: false }]);
    setNewSubTaskName('');
  };

  const handleSubmit = (raw: StepDraft) => {
    const chosen = canAssign && raw.assigneeUserId ? officers.find((o) => o.id === raw.assigneeUserId) : undefined;
    const assigneeUserId = chosen ? chosen.id : null;
    const assignee = chosen ? chosen.name : raw.assignee.trim();
    onSave({
      ...raw,
      assigneeUserId,
      assignee,
      subTasks,
    });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      dirty={form.formState.isDirty}
      size="lg"
      icon="pencil"
      title={step ? 'Sửa nhiệm vụ cụ thể' : 'Thêm nhiệm vụ cụ thể'}
      subtitle={groupName}
    >
      <Form form={form} onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <FormField label="Tên nhiệm vụ" name="name" required>
            <TextInput name="name" placeholder="Ví dụ: Gửi giấy mời đại biểu VIP" />
          </FormField>
        </div>
        <div className="sm:col-span-2">
          <FormField label="Yêu cầu thực hiện" name="requirement">
            <Textarea name="requirement" rows={3} />
          </FormField>
        </div>
        <FormField label="Giai đoạn" name="targetPhase">
          <Select name="targetPhase" options={STEP_PHASE_OPTIONS} />
        </FormField>
        {phase !== 'dday' ? (
          <FormField label="Số ngày so với ngày diễn ra" name="offsetDays" suffix={phase === 'after' ? 'ngày sau T0' : 'ngày trước T0'}>
            <NumberInput name="offsetDays" min={0} max={365} />
          </FormField>
        ) : (
          <p className="self-end pb-3 text-sm text-ink-2">Hạn chót là ngày diễn ra (T0).</p>
        )}
        {phase !== 'dday' && (
          <FormField label="Cách tính ngày" name="dayType">
            <Select name="dayType" options={DAY_TYPE_OPTIONS} />
          </FormField>
        )}
        {canAssign && officers.length > 0 && (
          <FormField label="Cán bộ chủ trì (theo tài khoản)" name="assigneeUserId">
            <Select
              name="assigneeUserId"
              placeholder="Chọn cán bộ hoặc nhập tên bên cạnh"
              options={officers.map((o) => ({ value: o.id as string, label: `${o.name} (${shortDepartmentName(o.department)})` }))}
            />
          </FormField>
        )}
        {(!canAssign || !pickedUserId) && (
          <FormField label="Tên người chủ trì" name="assignee" hint="Nếu không chọn tài khoản, nhập họ tên người chủ trì.">
            <TextInput name="assignee" placeholder="Ví dụ: Đ/c Nguyễn Văn A" />
          </FormField>
        )}
        <FormField label="Biểu mẫu liên kết" name="templateKey">
          <Select name="templateKey" options={templates.options} placeholder="Chưa gắn biểu mẫu" />
        </FormField>

        <div className="space-y-2 rounded-control border border-line bg-surface-2 p-3 sm:col-span-2">
          <p className="text-xs font-semibold text-ink">Việc nhỏ trong nhiệm vụ ({subTasks.length})</p>
          <div className="flex gap-2">
            <input
              type="text"
              aria-label="Tên việc nhỏ mới"
              value={newSubTaskName}
              onChange={(e) => setNewSubTaskName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addSubTaskItem();
                }
              }}
              placeholder="Thêm đầu việc nhỏ cho nhiệm vụ này..."
              className="h-9 min-w-0 flex-1 rounded-control border border-control-border bg-surface px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-line"
            />
            <Button type="button" variant="secondary" icon="plus" onClick={addSubTaskItem}>
              Thêm việc nhỏ
            </Button>
          </div>
          {subTasks.length > 0 && (
            <ul className="divide-y divide-line">
              {subTasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 py-1 text-sm text-ink-2">
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <IconButton
                    icon="trash"
                    tone="rose"
                    label={`Xóa việc nhỏ "${t.name}"`}
                    onClick={() => setSubTasks((prev) => prev.filter((x) => x.id !== t.id))}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="text-sm text-ink-2 sm:col-span-2" aria-live="polite">
          Hạn chót dự kiến: <strong>{formatVNDate(deadlineOf(cal, eventDate, timing), { weekday: true })}</strong> · {offsetLabel(timing)}
        </p>

        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="check">Lưu nhiệm vụ</Button>
        </div>
      </Form>
    </Dialog>
  );
}

type ModalTarget =
  | { kind: 'add-group' }
  | { kind: 'edit-group'; groupId: GroupId }
  | { kind: 'add-step'; groupId: GroupId }
  | { kind: 'edit-step'; groupId: GroupId; stepId: StepId }
  | null;

export function NewEventPlanStep({
  draft,
  groups,
  officers,
  canAssign,
  templates,
  submitting,
  onChangeGroups,
  onBack,
  onApplyStandardTemplate,
  onConfirm,
}: {
  draft: EventDraft;
  groups: ReadonlyArray<GroupInput>;
  officers: ReadonlyArray<Officer>;
  canAssign: boolean;
  templates: PlanScreenData['templates'];
  submitting: boolean;
  onChangeGroups: (next: GroupInput[]) => void;
  onBack: () => void;
  onApplyStandardTemplate: () => void;
  onConfirm: (groups: ReadonlyArray<GroupInput>) => void;
}) {
  const { settings } = useAppContext();
  const cal = useCalendar();
  const toast = useToast();
  const [opened, setOpened] = useState<ReadonlySet<GroupId>>(() => new Set(groups[0] ? [groups[0].id] : []));
  const [modal, setModal] = useState<ModalTarget>(null);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);

  const allowedDepts = useMemo(
    () => new Set([draft.department, ...draft.supportingDepartments]),
    [draft.department, draft.supportingDepartments],
  );
  const scopedOfficers = useMemo(
    () => officers.filter((o) => allowedDepts.has(o.department)),
    [allowedDepts, officers],
  );

  const validation = useMemo(() => validateDraftPlan(groups), [groups]);
  const unassignedGroupSet = useMemo(() => new Set(validation.unassignedGroupIds), [validation.unassignedGroupIds]);
  const unassignedStepSet = useMemo(() => new Set(validation.unassignedStepIds), [validation.unassignedStepIds]);

  const toggleGroupOpen = (id: GroupId) => {
    setOpened((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const expandAll = () => setOpened(new Set(groups.map((g) => g.id)));
  const collapseAll = () => setOpened(new Set());
  const allOpen = groups.length > 0 && groups.every((g) => opened.has(g.id));

  const updateGroupLead = (groupId: GroupId, leadName: string) => {
    onChangeGroups(groups.map((g) => (g.id === groupId ? { ...g, leadPerson: leadName } : g)));
  };

  const updateStepAssignee = (groupId: GroupId, stepId: StepId, next: { assigneeUserId: UserId | null; assigneeName: string }) => {
    onChangeGroups(groups.map((g) => (
      g.id !== groupId
        ? g
        : {
            ...g,
            steps: g.steps.map((s) => (s.id === stepId ? { ...s, assigneeUserId: next.assigneeUserId, assignee: next.assigneeName } : s)),
          }
    )));
  };

  const assignGroupLeadToSteps = (groupId: GroupId, onlyUnassigned: boolean) => {
    const group = groups.find((g) => g.id === groupId);
    if (!group || !group.leadPerson.trim()) return;
    const trimmed = group.leadPerson.trim();
    const matched = canAssign ? scopedOfficers.find((o) => o.name === trimmed) : undefined;
    const assigneeUserId = matched ? matched.id : null;
    onChangeGroups(groups.map((g) => (
      g.id !== groupId
        ? g
        : {
            ...g,
            steps: g.steps.map((s) => {
              const isEmpty = s.assigneeUserId === null && s.assignee.trim() === '';
              if (onlyUnassigned && !isEmpty) return s;
              return { ...s, assigneeUserId, assignee: trimmed };
            }),
          }
    )));
  };

  const removeGroup = (groupId: GroupId) => {
    onChangeGroups(groups.filter((g) => g.id !== groupId));
  };

  const removeStep = (groupId: GroupId, stepId: StepId) => {
    onChangeGroups(groups.map((g) => (
      g.id !== groupId ? g : { ...g, steps: g.steps.filter((s) => s.id !== stepId) }
    )));
  };

  const saveGroupModal = (nextDraft: GroupDraft) => {
    if (modal?.kind === 'edit-group') {
      onChangeGroups(groups.map((g) => (g.id === modal.groupId ? { ...g, ...nextDraft } : g)));
    } else {
      const id = newId<'TaskGroup'>();
      const sort = groups.reduce((m, g) => Math.max(m, g.sort), -1) + 1;
      onChangeGroups([...groups, { id, ...nextDraft, sort, steps: [] }]);
      setOpened((prev) => new Set(prev).add(id));
    }
    setModal(null);
  };

  const saveStepModal = (nextFields: Omit<StepInput, 'id' | 'sort' | 'done' | 'links'>) => {
    if (!modal || (modal.kind !== 'add-step' && modal.kind !== 'edit-step')) return;
    const group = groups.find((g) => g.id === modal.groupId);
    if (!group) return;
    if (modal.kind === 'add-step') {
      const sort = group.steps.reduce((m, s) => Math.max(m, s.sort), -1) + 1;
      const step: StepInput = {
        ...nextFields,
        id: newId<'Step'>(),
        links: [],
        sort,
        done: false,
      };
      onChangeGroups(groups.map((g) => (g.id === group.id ? { ...g, steps: [...g.steps, step] } : g)));
      setOpened((prev) => new Set(prev).add(group.id));
    } else {
      onChangeGroups(groups.map((g) => (
        g.id !== group.id
          ? g
          : { ...g, steps: g.steps.map((s) => (s.id === modal.stepId ? { ...s, ...nextFields } : s)) }
      )));
    }
    setModal(null);
  };

  const handleConfirmClick = () => {
    if (!validation.valid) {
      setAttemptedSubmit(true);
      const groupsToOpen = new Set(opened);
      for (const g of groups) {
        if (g.steps.length === 0 || unassignedGroupSet.has(g.id) || g.steps.some((s) => unassignedStepSet.has(s.id))) {
          groupsToOpen.add(g.id);
        }
      }
      setOpened(groupsToOpen);

      if (validation.groupCount === 0 || validation.stepCount === 0) {
        toast.error('Cần có ít nhất 1 nhóm việc và 1 nhiệm vụ cụ thể đã phân công chủ trì.');
        return;
      }
      if (validation.emptyGroupIds.length > 0) {
        toast.error(`Còn ${validation.emptyGroupIds.length} nhóm việc chưa có nhiệm vụ cụ thể nào.`);
      } else {
        toast.error(
          `Chưa thể tạo sự kiện: còn ${validation.unassignedGroupIds.length} nhóm việc và ${validation.unassignedStepIds.length} nhiệm vụ chưa phân công người chủ trì.`,
        );
      }
      const firstId = validation.unassignedGroupIds[0]
        ? `draft-group-${validation.unassignedGroupIds[0]}`
        : validation.emptyGroupIds[0]
          ? `draft-group-${validation.emptyGroupIds[0]}`
          : validation.unassignedStepIds[0]
            ? `draft-step-${validation.unassignedStepIds[0]}`
            : null;
      if (firstId) {
        document.getElementById(firstId)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    onConfirm(groups);
  };

  const missingSummaryParts: string[] = [];
  if (validation.groupCount === 0) missingSummaryParts.push('chưa có nhóm việc nào');
  else if (validation.stepCount === 0) missingSummaryParts.push('chưa có nhiệm vụ cụ thể nào');
  else {
    if (validation.emptyGroupIds.length > 0) missingSummaryParts.push(`${validation.emptyGroupIds.length} nhóm việc chưa có nhiệm vụ`);
    if (validation.unassignedGroupIds.length > 0) missingSummaryParts.push(`${validation.unassignedGroupIds.length} nhóm việc chưa có chủ trì`);
    if (validation.unassignedStepIds.length > 0) missingSummaryParts.push(`${validation.unassignedStepIds.length} nhiệm vụ chưa có chủ trì`);
  }

  const modalGroup = modal && 'groupId' in modal ? groups.find((g) => g.id === modal.groupId) : undefined;
  const modalStep = modal?.kind === 'edit-step' && modalGroup ? modalGroup.steps.find((s) => s.id === modal.stepId) : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface-2 px-4 py-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-semibold text-ink">{draft.name}</p>
          <p className="text-xs text-ink-2">
            {`${formatVNDate(draft.eventDate)} · ${draft.eventTime} · ${draft.location || 'Chưa rõ địa điểm'} · Chủ trì: ${draft.department}`}
          </p>
        </div>
        <Button variant="secondary" icon="arrow-left" disabled={submitting} onClick={onBack}>
          Quay lại sửa thông tin
        </Button>
      </div>

      <Alert
        tone={validation.valid ? 'success' : attemptedSubmit ? 'danger' : 'warning'}
        title={
          validation.valid
            ? `Đã phân công đủ ${validation.groupCount} nhóm việc và ${validation.stepCount} nhiệm vụ`
            : 'Bắt buộc phân công người chủ trì trước khi tạo sự kiện'
        }
      >
        {validation.valid
          ? 'Toàn bộ nhóm việc và từng nhiệm vụ cụ thể đã có người chủ trì. Bấm "Hoàn tất & Tạo sự kiện" để lưu sự kiện.'
          : validation.groupCount === 0 || validation.stepCount === 0
            ? 'Hãy thêm nhóm việc và ít nhất một nhiệm vụ cụ thể (hoặc nạp quy trình chuẩn SCE), sau đó phân công người chủ trì cho từng mục.'
            : `Hiện còn ${missingSummaryParts.join(' và ')}. Hệ thống chưa cho phép tạo sự kiện nếu còn nhóm việc hoặc nhiệm vụ chưa có người chủ trì.`}
      </Alert>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" icon="plus" disabled={submitting} onClick={() => setModal({ kind: 'add-group' })}>
          Thêm nhóm việc
        </Button>
        {groups.length > 0 && (
          <Button variant="ghost" icon="layers" onClick={allOpen ? collapseAll : expandAll}>
            {allOpen ? 'Thu gọn tất cả' : 'Mở tất cả nhóm'}
          </Button>
        )}
        {groups.length === 0 && (
          <Button variant="secondary" icon="list-check" disabled={submitting} onClick={onApplyStandardTemplate}>
            {`Nạp quy trình chuẩn SCE (${buildInitialDraftGroups(true, settings).length} nhóm)`}
          </Button>
        )}
      </div>

      {groups.length === 0 ? (
        <div className="rounded-card border border-line bg-surface">
          <EmptyState
            icon="list-check"
            title="Chưa có nhóm việc nào cho sự kiện mới"
            text="Thêm nhóm việc mới hoặc nạp khung quy trình chuẩn SCE rồi phân công người chủ trì cho từng nhiệm vụ trước khi tạo sự kiện."
            action={(
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="secondary" icon="plus" onClick={() => setModal({ kind: 'add-group' })}>Thêm nhóm việc</Button>
                <Button icon="list-check" onClick={onApplyStandardTemplate}>Nạp quy trình chuẩn SCE</Button>
              </div>
            )}
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {PHASES.map((phase) => {
            const items = groups.filter((g) => g.phase === phase.id);
            if (items.length === 0) return null;
            return (
              <section key={phase.id} aria-label={phase.title}>
                <h3 className="border-b border-line px-3 pb-1.5 pt-3 text-xs font-semibold text-ink-muted">
                  {phase.title} <span className="font-normal">· {items.length} nhóm việc</span>
                </h3>
                {items.map((group) => {
                  const isOpen = opened.has(group.id);
                  const isBidding = isBiddingTaskGroup(group);
                  const missingLead = unassignedGroupSet.has(group.id);
                  const missingSteps = isBidding ? 0 : group.steps.filter((s) => unassignedStepSet.has(s.id)).length;
                  const readyCount = group.steps.length - missingSteps;
                  const groupReady = isBidding ? !missingLead : (!missingLead && group.steps.length > 0 && missingSteps === 0);
                  const menu: RowMenuItem[] = isBidding
                    ? [{ id: 'delete', label: 'Xóa nhóm việc', icon: 'trash', tone: 'danger', onSelect: () => removeGroup(group.id) }]
                    : [
                        { id: 'add-step', label: 'Thêm nhiệm vụ cụ thể', icon: 'plus', onSelect: () => setModal({ kind: 'add-step', groupId: group.id }) },
                        { id: 'edit', label: 'Sửa nhóm việc', icon: 'pencil', onSelect: () => setModal({ kind: 'edit-group', groupId: group.id }) },
                        ...(group.leadPerson.trim() && group.steps.length > 0
                          ? [{ id: 'assign-all', label: 'Áp dụng chủ trì nhóm cho mọi nhiệm vụ', icon: 'users' as const, onSelect: () => assignGroupLeadToSteps(group.id, false) }]
                          : []),
                        { id: 'delete', label: 'Xóa nhóm việc', icon: 'trash', tone: 'danger', onSelect: () => removeGroup(group.id) },
                      ];

                  return (
                    <div key={group.id} id={`draft-group-${group.id}`} className="border-b border-line last:border-b-0">
                      <div className="flex flex-wrap items-center gap-2 bg-surface-2 px-2 py-2">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => toggleGroupOpen(group.id)}
                          className="flex min-h-touch min-w-0 flex-1 basis-60 items-center gap-2 rounded-control px-1 text-left hover:bg-surface-3"
                        >
                          <Icon name="chevron-right" size={16} className={cn('shrink-0 text-ink-muted transition-transform', isOpen && 'rotate-90')} />
                          <span className="min-w-0 text-sm font-semibold text-ink">{group.name}</span>
                        </button>

                        <Badge tone={groupReady ? 'emerald' : 'rose'}>
                          {isBidding
                            ? (missingLead ? 'Chưa phân công chủ trì nhóm' : 'Đã giao 1 chủ trì · Đồng bộ từ Đấu thầu')
                            : group.steps.length === 0
                              ? 'Chưa có nhiệm vụ'
                              : missingLead && missingSteps > 0
                                ? `Thiếu chủ trì nhóm & ${missingSteps} nhiệm vụ`
                                : missingLead
                                  ? 'Chưa phân công chủ trì nhóm'
                                  : missingSteps > 0
                                    ? `Còn ${missingSteps}/${group.steps.length} nhiệm vụ chưa giao`
                                    : `Đủ ${readyCount}/${group.steps.length}`}
                        </Badge>

                        <div className="w-56 shrink-0">
                          <LeadPicker
                            mode="group"
                            label={`Chủ trì nhóm "${group.name}"`}
                            assigneeUserId={null}
                            assigneeName={group.leadPerson}
                            officers={scopedOfficers}
                            canAssign={canAssign}
                            invalid={missingLead && attemptedSubmit}
                            onChange={({ assigneeName }) => updateGroupLead(group.id, assigneeName)}
                          />
                        </div>

                        {!isBidding && group.leadPerson.trim() && missingSteps > 0 && (
                          <Button
                            variant="ghost"
                            icon="users"
                            onClick={() => assignGroupLeadToSteps(group.id, true)}
                          >
                            Gán cho cả nhóm
                          </Button>
                        )}

                        <div className="flex items-center">
                          {!isBidding && (
                            <IconButton
                              icon="plus"
                              label={`Thêm nhiệm vụ vào "${group.name}"`}
                              onClick={() => setModal({ kind: 'add-step', groupId: group.id })}
                            />
                          )}
                          <RowMenu label={`Thao tác với nhóm "${group.name}"`} items={menu} />
                        </div>
                      </div>

                      {isOpen && (
                        <div className="bg-surface">
                          {isBidding ? (
                            <div className="border-t border-line px-4 py-3 text-xs text-ink-2">
                              Nhóm 1 chỉ phân công 01 cán bộ chủ trì tại đây. Khi cán bộ khởi tạo và liên kết gói thầu với sự kiện bên phân hệ Đấu thầu, các công việc chi tiết và tiến độ sẽ tự động hiển thị bên sự kiện (không tạo hay chỉnh sửa thủ công ở đây).
                            </div>
                          ) : group.steps.length === 0 ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-sm text-ink-muted">
                              <span>Nhóm này chưa có nhiệm vụ cụ thể nào. Bắt buộc thêm ít nhất 1 nhiệm vụ hoặc xóa nhóm.</span>
                              <Button variant="secondary" icon="plus" onClick={() => setModal({ kind: 'add-step', groupId: group.id })}>
                                Thêm nhiệm vụ
                              </Button>
                            </div>
                          ) : (
                            <ul>
                              {group.steps.map((step) => {
                                const stepMissing = unassignedStepSet.has(step.id);
                                const deadline = deadlineOf(cal, draft.eventDate, step);
                                return (
                                  <li
                                    key={step.id}
                                    id={`draft-step-${step.id}`}
                                    className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2"
                                  >
                                    <div className="min-w-0 flex-1 basis-60">
                                      <p className="text-sm font-medium text-ink">{step.name}</p>
                                      <p className="text-xs text-ink-muted">
                                        {`${formatVNDate(deadline)} · ${offsetLabel(step)}`}
                                        {step.subTasks.length > 0 && ` · ${step.subTasks.length} việc nhỏ`}
                                      </p>
                                    </div>
                                    <div className="w-60 shrink-0">
                                      <LeadPicker
                                        mode="step"
                                        label={`Chủ trì nhiệm vụ "${step.name}"`}
                                        assigneeUserId={step.assigneeUserId}
                                        assigneeName={step.assignee}
                                        officers={scopedOfficers}
                                        canAssign={canAssign}
                                        invalid={stepMissing}
                                        onChange={(next) => updateStepAssignee(group.id, step.id, next)}
                                      />
                                    </div>
                                    <div className="flex items-center">
                                      <IconButton
                                        icon="pencil"
                                        label={`Sửa nhiệm vụ "${step.name}"`}
                                        onClick={() => setModal({ kind: 'edit-step', groupId: group.id, stepId: step.id })}
                                      />
                                      <IconButton
                                        icon="trash"
                                        tone="rose"
                                        label={`Xóa nhiệm vụ "${step.name}"`}
                                        onClick={() => removeStep(group.id, step.id)}
                                      />
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <Button variant="secondary" icon="arrow-left" disabled={submitting} onClick={onBack}>
          Quay lại thông tin sự kiện
        </Button>
        <div className="flex flex-wrap items-center gap-3">
          <span className={cn('text-xs font-medium', validation.valid ? 'text-ink-2' : 'text-danger-ink')}>
            {validation.valid
              ? `Sẵn sàng tạo sự kiện (${validation.groupCount} nhóm · ${validation.stepCount} nhiệm vụ)`
              : missingSummaryParts.length > 0
                ? `Không thể tạo: ${missingSummaryParts.join(', ')}`
                : 'Chưa đủ điều kiện tạo sự kiện'}
          </span>
          <Button
            type="button"
            icon="check"
            loading={submitting}
            onClick={handleConfirmClick}
          >
            Hoàn tất &amp; Tạo sự kiện
          </Button>
        </div>
      </div>

      {(modal?.kind === 'add-group' || (modal?.kind === 'edit-group' && modalGroup)) && (
        <DraftGroupDialog
          group={modal.kind === 'edit-group' ? modalGroup : undefined}
          officers={scopedOfficers}
          onSave={saveGroupModal}
          onClose={() => setModal(null)}
        />
      )}

      {((modal?.kind === 'add-step' && modalGroup) || (modal?.kind === 'edit-step' && modalGroup && modalStep)) && (
        <DraftStepDialog
          eventDate={draft.eventDate}
          groupName={modalGroup.name}
          step={modal.kind === 'edit-step' ? modalStep : undefined}
          officers={scopedOfficers}
          canAssign={canAssign}
          templates={templates}
          onSave={saveStepModal}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
