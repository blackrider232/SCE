'use client';

import { useEffect, useRef } from 'react';
import { useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button, Checkbox, DateInput, Form, FormField, MoneyInput, NumberInput, Select, Textarea, TextInput, TimeInput, useToast, useZodForm } from '@/components/ui';
import { useAppContext, useCalendar } from '@/core/auth';
import { newId, type EventId, type HallTemplateId, type IsoDate, type Vnd } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { addWorkdays, formatVNDate } from '@/core/dates';
import { DEPARTMENTS, type DepartmentName } from '@/core/vocab';
import type { EventDraft, SceEvent } from '../contract';
import { templateStepCount } from '../domain/instantiate';
import { CHAIR_DEPARTMENTS, eventFields } from '../domain/schemas';
import type { EventHallOption } from './plan-context';

/** m2 §1.7: the actor's own department, else this one. */
const DEFAULT_LEAD_DEPARTMENT: DepartmentName = 'Phòng Xúc tiến đầu tư';
const OTHER_VENUE = '__other__';
const EMPTY_HALLS: ReadonlyArray<EventHallOption> = [];

const codeOf = (name: DepartmentName) => DEPARTMENTS.find((d) => d.name === name)!.code;
const formatHallLocation = (h: EventHallOption): string => (h.location ? `${h.name} (${h.location})` : h.name);

/** The command's event fields, with checkboxes per department and an optional money field as the form presents them. */
const eventFormSchema = eventFields
  .omit({ supportingDepartments: true, budget: true, type: true })
  .extend({
    type: eventFields.shape.type.optional(),
    venueChoice: z.string().optional(),
    budget: z.number().int().min(0).optional(),
    supporting: z.record(z.string(), z.boolean().optional()),
    applyStandardTemplate: z.boolean(),
  })
  .transform(({ supporting, budget, venueChoice: _vc, type, ...rest }): EventDraft => ({
    ...rest,
    type: type ?? 'hoi_nghi',
    budget: budget === undefined ? null : (budget as Vnd),
    supportingDepartments: CHAIR_DEPARTMENTS.filter((d) => d !== rest.department && supporting[codeOf(d)]),
  }));

export function EventForm({ event, initialDraft, initialHallTemplateId, submitLabel, departments, hallTemplates, today, onDone, onNext, onCancel, cancelHref }: {
  /** Absent: create. */
  event?: SceEvent;
  /** Prefill values when returning from Step 2 in the creation wizard. */
  initialDraft?: EventDraft;
  initialHallTemplateId?: HallTemplateId | null;
  submitLabel?: string;
  /** Departments the actor may chair an event for. */
  departments: ReadonlyArray<DepartmentName>;
  /** Preset hall templates the actor may pick for the event venue. */
  hallTemplates?: ReadonlyArray<EventHallOption>;
  today: IsoDate;
  onDone?: (id: EventId) => void;
  /** When provided on creation, hands off draft to Step 2 instead of writing the event immediately. */
  onNext?: (draft: EventDraft, hallTemplateId: HallTemplateId | null) => void;
  /** In a dialog: close it. */
  onCancel?: () => void;
  /** On a page: "Hủy" is a link back. */
  cancelHref?: string;
}) {
  const { profile } = useAppContext();
  const cal = useCalendar();
  const run = useCommand();
  const toast = useToast();
  const halls = hallTemplates ?? EMPTY_HALLS;
  const lead = event?.department ?? initialDraft?.department ?? [profile.department, DEFAULT_LEAD_DEPARTMENT].find((d) => d !== null && departments.includes(d)) ?? departments[0];
  const options = [...new Set([...(event ? [event.department] : []), ...departments])].map((d) => ({ value: d, label: d }));

  const seed = event ?? initialDraft;
  const matchedHall = initialHallTemplateId !== undefined
    ? halls.find((h) => h.id === initialHallTemplateId)
    : seed
      ? halls.find((h) => seed.location === formatHallLocation(h) || seed.location === h.name || seed.location === h.location)
      : undefined;
  const initialVenueChoice = seed ? (matchedHall ? matchedHall.id : OTHER_VENUE) : (halls[0]?.id ?? OTHER_VENUE);
  const initialLocation = seed ? seed.location : (halls[0] ? formatHallLocation(halls[0]) : '');

  const venueOptions = [
    ...halls.map((h) => ({ value: h.id, label: formatHallLocation(h) })),
    { value: OTHER_VENUE, label: 'Địa điểm khác (tự nhập)' },
  ];

  const form = useZodForm(eventFormSchema, {
    defaultValues: seed
      ? {
          name: seed.name, type: seed.type, eventDate: seed.eventDate, eventTime: seed.eventTime, venueChoice: initialVenueChoice, location: initialLocation,
          department: seed.department, leadPerson: seed.leadPerson, targetGuests: seed.targetGuests, budget: seed.budget ?? undefined,
          note: seed.note, applyStandardTemplate: event ? false : initialDraft!.applyStandardTemplate,
          supporting: Object.fromEntries(seed.supportingDepartments.map((d) => [codeOf(d), true])),
        }
      : {
          name: '', type: 'hoi_nghi', eventDate: addWorkdays(cal, today, 15), eventTime: '08:30', venueChoice: initialVenueChoice, location: initialLocation,
          department: lead, leadPerson: profile.fullname, targetGuests: 150, note: '', applyStandardTemplate: true, supporting: {},
        },
  });
  const chosenLead = useWatch({ control: form.control, name: 'department' });
  const chosenVenue = useWatch({ control: form.control, name: 'venueChoice' }) ?? initialVenueChoice;
  const chosenTemplate = halls.find((h) => h.id === chosenVenue);

  const isFirstVenueRender = useRef(true);
  useEffect(() => {
    if (isFirstVenueRender.current) {
      isFirstVenueRender.current = false;
      return;
    }
    const tmpl = halls.find((h) => h.id === chosenVenue);
    if (tmpl) {
      form.setValue('location', formatHallLocation(tmpl), { shouldValidate: true });
      form.clearErrors('location');
      return;
    }
    const current = form.getValues('location');
    if (halls.some((h) => current === formatHallLocation(h) || current === h.name)) {
      form.setValue('location', '', { shouldValidate: false });
    }
  }, [chosenVenue, halls, form]);

  const submit = async (draft: EventDraft) => {
    const template = halls.find((h) => h.id === form.getValues('venueChoice'));
    if (!template && halls.length > 0 && !draft.location.trim()) {
      form.setError('location', { type: 'manual', message: 'Vui lòng nhập địa điểm tổ chức' });
      return;
    }
    const finalDraft: EventDraft = {
      ...draft,
      type: event?.type ?? 'hoi_nghi',
      location: template ? formatHallLocation(template) : draft.location.trim(),
    };
    if (!event) {
      if (onNext) {
        onNext(finalDraft, template?.id ?? null);
        return;
      }
      const id = newId<'Event'>();
      const created = await run('progress.createEvent', { id, draft: finalDraft }, {
        success: finalDraft.applyStandardTemplate ? 'Đã khởi tạo sự kiện và toàn bộ khung quy trình chuẩn SCE!' : 'Đã tạo sự kiện. Hãy thêm nhóm việc hoặc áp dụng quy trình chuẩn.',
      });
      if (!created) return;
      if (template) {
        await run('venue.setEventHall', { eventId: id, version: null, templateId: template.id, seats: 'release' });
      }
      await run('comms.provisionForm', { eventId: id }, { undoable: false, refresh: false });
      onDone?.(id);
      return;
    }
    // The patch schema drops applyStandardTemplate, which only matters on create.
    const saved = await run('progress.updateEvent', { id: event.id, version: event.version, patch: finalDraft }, { success: `Đã cập nhật sự kiện "${finalDraft.name}"` });
    if (!saved) return;
    if (saved.eventDate !== event.eventDate) toast.info(`Đã cập nhật lại hạn chót của các bước theo ngày tổ chức mới (${formatVNDate(saved.eventDate)}).`);
    onDone?.(event.id);
  };

  const full = 'sm:col-span-2';
  return (
    <Form form={form} onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <div className={full}>
        <FormField label="Tên sự kiện" name="name" required>
          <TextInput name="name" placeholder="Ví dụ: Hội nghị Xúc tiến đầu tư Hà Nội - Hoa Kỳ 2026" />
        </FormField>
      </div>
      <FormField label="Ngày tổ chức" name="eventDate" required hint="Hạn chót của mọi bước việc tính theo ngày này.">
        <DateInput name="eventDate" showHolidays />
      </FormField>
      <FormField label="Giờ khai mạc" name="eventTime">
        <TimeInput name="eventTime" />
      </FormField>
      <div className={full}>
        <FormField
          label="Địa điểm / Hội trường"
          name="venueChoice"
          hint={chosenTemplate
            ? (!event
                ? `Tự động gán sơ đồ hội trường "${chosenTemplate.name}" cho sự kiện sau khi tạo.`
                : 'Chọn từ danh sách hội trường mẫu hoặc chọn "Địa điểm khác" để tự nhập.')
            : undefined}
        >
          <Select name="venueChoice" options={venueOptions} />
        </FormField>
      </div>
      {!chosenTemplate && (
        <div className={full}>
          <FormField label={halls.length > 0 ? 'Nhập địa điểm khác' : 'Địa điểm'} name="location" required={halls.length > 0}>
            <TextInput name="location" placeholder="Ví dụ: Trung tâm Hội nghị Quốc tế, 11 Lê Hồng Phong" />
          </FormField>
        </div>
      )}
      <div className={full}>
        <FormField label="Phòng chủ trì" name="department" required>
          <Select name="department" options={options} />
        </FormField>
      </div>
      {!event && (
        <div className={full}>
          <Checkbox
            name="applyStandardTemplate"
            label="Áp dụng quy trình chuẩn SCE"
            description={`Tạo sẵn 7 nhóm việc và ${templateStepCount('hoi_nghi')} bước việc, hạn chót tính theo ngày tổ chức.`}
          />
        </div>
      )}

      <h3 className="border-t border-line pt-4 text-sm font-semibold text-ink sm:col-span-2">Thông tin thêm</h3>
      <div className={full}>
        <FormField label="Cán bộ chủ trì" name="leadPerson">
          <TextInput name="leadPerson" placeholder="Ví dụ: Nguyễn Văn A" />
        </FormField>
      </div>
      <fieldset className={full}>
        <legend className="text-sm font-medium text-ink">Phòng phối hợp</legend>
        <p className="text-xs text-ink-muted">Cán bộ các phòng phối hợp cùng cập nhật tiến độ của sự kiện.</p>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {CHAIR_DEPARTMENTS.filter((d) => d !== chosenLead).map((d) => (
            <Checkbox key={d} name={`supporting.${codeOf(d)}`} label={d} />
          ))}
        </div>
      </fieldset>
      <FormField label="Số khách dự kiến" name="targetGuests" required suffix="đại biểu">
        <NumberInput name="targetGuests" min={1} />
      </FormField>
      <FormField label="Kinh phí dự kiến" name="budget">
        <MoneyInput name="budget" />
      </FormField>
      <div className={full}>
        <FormField label="Chỉ đạo chung" name="note" hint="Hiện ở đầu kế hoạch của sự kiện.">
          <Textarea name="note" placeholder="Lưu ý quan trọng từ Lãnh đạo hoặc Ban Giám đốc" />
        </FormField>
      </div>
      <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
        {cancelHref ? <Button variant="secondary" href={cancelHref}>Hủy</Button> : <Button variant="secondary" onClick={onCancel}>Hủy</Button>}
        <Button type="submit" icon={!event && onNext ? 'arrow-right' : 'check'} loading={form.formState.isSubmitting}>{submitLabel ?? (event ? 'Lưu thay đổi' : 'Tạo sự kiện')}</Button>
      </div>
    </Form>
  );
}
