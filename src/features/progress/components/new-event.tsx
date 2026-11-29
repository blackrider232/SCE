'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Badge, SectionCard, cn, useToast } from '@/components/ui';
import { useAppContext } from '@/core/auth';
import { newId, type HallTemplateId, type IsoDate } from '@/core/brand';
import { useCommand } from '@/core/commands';
import type { DepartmentName } from '@/core/vocab';
import type { EventDraft } from '../contract';
import type { GroupInput } from '../domain/schemas';
import { EventForm } from './event-form';
import { NewEventPlanStep, buildInitialDraftGroups, validateDraftPlan } from './new-event-plan-step';
import type { EventHallOption, Officer, PlanScreenData } from './plan-context';

export function NewEvent({
  departments,
  today,
  hallTemplates,
  officers = [],
  canAssign = false,
  templates = [],
}: {
  departments: ReadonlyArray<DepartmentName>;
  today: IsoDate;
  hallTemplates?: ReadonlyArray<EventHallOption>;
  officers?: ReadonlyArray<Officer>;
  canAssign?: boolean;
  templates?: PlanScreenData['templates'];
}) {
  const router = useRouter();
  const run = useCommand();
  const toast = useToast();
  const { settings } = useAppContext();

  const [step, setStep] = useState<1 | 2>(1);
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const [hallTemplateId, setHallTemplateId] = useState<HallTemplateId | null>(null);
  const [groups, setGroups] = useState<GroupInput[]>([]);
  const [initializedForTemplate, setInitializedForTemplate] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleStep1Next = (nextDraft: EventDraft, nextHallId: HallTemplateId | null) => {
    const allowedDepts = new Set([nextDraft.department, ...nextDraft.supportingDepartments]);
    const validOfficerIds = new Set(officers.filter((o) => allowedDepts.has(o.department)).map((o) => o.id));

    if (initializedForTemplate === null || (groups.length === 0 && initializedForTemplate === false && nextDraft.applyStandardTemplate)) {
      setGroups(buildInitialDraftGroups(nextDraft.applyStandardTemplate, settings));
      setInitializedForTemplate(nextDraft.applyStandardTemplate);
    } else {
      setGroups((prev) =>
        prev.map((g) => ({
          ...g,
          steps: g.steps.map((s) => ({
            ...s,
            assigneeUserId: canAssign && s.assigneeUserId && validOfficerIds.has(s.assigneeUserId) ? s.assigneeUserId : null,
          })),
        })),
      );
    }

    setDraft(nextDraft);
    setHallTemplateId(nextHallId);
    setStep(2);
    if (typeof window !== 'undefined') window.scrollTo?.({ top: 0 });
  };

  const handleConfirmCreate = async (finalGroups: ReadonlyArray<GroupInput>) => {
    if (!draft || submitting) return;
    const check = validateDraftPlan(finalGroups);
    if (!check.valid) return;

    setSubmitting(true);
    try {
      const id = newId<'Event'>();
      const created = await run(
        'progress.createEvent',
        { id, draft: { ...draft, applyStandardTemplate: false } },
        { refresh: false },
      );
      if (!created) return;

      const allowedDepts = new Set([draft.department, ...draft.supportingDepartments]);
      const validOfficerIds = new Set(officers.filter((o) => allowedDepts.has(o.department)).map((o) => o.id));
      const normalizedGroups: GroupInput[] = finalGroups.map((g, gi) => ({
        ...g,
        leadPerson: g.leadPerson.trim(),
        sort: gi,
        steps: g.steps.map((s, si) => ({
          ...s,
          sort: si,
          assigneeUserId: canAssign && s.assigneeUserId && validOfficerIds.has(s.assigneeUserId) ? s.assigneeUserId : null,
          assignee: s.assignee.trim(),
        })),
      }));

      const savedGroups = await run(
        'progress.createGroups',
        { eventId: id, groups: normalizedGroups },
        { undoable: false, refresh: false },
      );
      if (!savedGroups) {
        await run('progress.deleteEvent', { id, version: created.version }, { undoable: false, refresh: false });
        return;
      }

      if (hallTemplateId) {
        await run(
          'venue.setEventHall',
          { eventId: id, version: null, templateId: hallTemplateId, seats: 'release' },
          { undoable: false, refresh: false },
        );
      }

      await run('comms.provisionForm', { eventId: id }, { undoable: false, refresh: false });

      toast.success(`Đã tạo sự kiện "${draft.name}" và phân công đủ ${normalizedGroups.length} nhóm việc!`);
      router.push(`/events/${id}/plan`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={cn('space-y-4', step === 1 ? 'max-w-3xl' : 'max-w-5xl')}>
      <nav aria-label="Các bước tạo sự kiện" className="flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface px-4 py-2.5 text-sm">
        <span className={cn('flex items-center gap-2 font-medium', step === 1 ? 'text-ink' : 'text-ink-muted')}>
          <Badge tone={step === 1 ? 'blue' : 'emerald'}>Bước 1</Badge>
          <span>Thông tin sự kiện</span>
        </span>
        <span aria-hidden className="text-ink-muted">→</span>
        <span className={cn('flex items-center gap-2 font-medium', step === 2 ? 'text-ink' : 'text-ink-muted')}>
          <Badge tone={step === 2 ? 'blue' : 'slate'}>Bước 2</Badge>
          <span>Phân công nhóm việc &amp; nhiệm vụ cụ thể</span>
        </span>
      </nav>

      {step === 1 || !draft ? (
        <SectionCard
          title="Tạo sự kiện mới"
          subtitle="Bước 1/2: Nhập thông tin sự kiện rồi chuyển sang bước phân công người chủ trì cho các nhóm việc và nhiệm vụ cụ thể."
        >
          <EventForm
            departments={departments}
            hallTemplates={hallTemplates}
            initialDraft={draft ?? undefined}
            initialHallTemplateId={draft ? hallTemplateId : undefined}
            submitLabel="Tiếp tục: Phân công nhóm việc"
            today={today}
            cancelHref="/events"
            onNext={handleStep1Next}
          />
        </SectionCard>
      ) : (
        <SectionCard
          title="Phân công nhóm việc và nhiệm vụ cụ thể"
          subtitle="Bước 2/2: Bổ sung nhiệm vụ nếu cần và phân công người chủ trì cho mọi nhóm việc, mọi nhiệm vụ trước khi lưu sự kiện."
        >
          <NewEventPlanStep
            draft={draft}
            groups={groups}
            officers={officers}
            canAssign={canAssign}
            templates={templates}
            submitting={submitting}
            onChangeGroups={setGroups}
            onBack={() => setStep(1)}
            onApplyStandardTemplate={() => {
              setGroups(buildInitialDraftGroups(true, settings));
              setInitializedForTemplate(true);
            }}
            onConfirm={handleConfirmCreate}
          />
        </SectionCard>
      )}
    </div>
  );
}
