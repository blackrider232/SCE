'use client';

// The system settings, one page each in the Quản trị sidebar: Đơn vị & phòng ban (/admin/settings), Định mức & báo
// cáo (/admin/settings/quotas), Ngày nghỉ lễ (/admin/settings/holidays). Each settings form has its own save (core
// B12, B15, B39). Org identity and quotas reach every module through ctx.settings / useSettings(); nothing is copied.

import { useState } from 'react';
import type { z } from 'zod';
import { Alert, Badge, Button, DataTable, DateInput, Dialog, Form, FormField, IconButton, LinkTabs, NumberInput, SectionCard, Select, TextInput, useDialogs, useToast, useZodForm, type Column } from '@/components/ui';
import { useAppContext } from '@/core/auth';
import type { IsoDate } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { formatVNDate, type Holiday } from '@/core/dates';
import type { SettingsPatch, SystemSettings } from '@/core/settings';
import { DEPARTMENTS } from '@/core/vocab';
import { SETTINGS_FIELDS, type SettingsField } from '../domain/labels';
import { HOLIDAY_KINDS, HOLIDAY_KIND_LABELS, holidayFields, settingsFormSchema, SETTINGS_LIMITS } from '../domain/schemas';

type SettingsForm = z.output<typeof settingsFormSchema>;
type FormKey = keyof SettingsForm & SettingsField;

const AGENCY_FIELDS = ['parentAgency', 'agencyShortName', 'agencyName'] as const satisfies ReadonlyArray<FormKey>;
const QUOTA_FIELDS = ['dailyReportThresholdDays', 'fieldPresenceHours', 'guestQuotaPercent', 'badgeQuotaPercent'] as const satisfies ReadonlyArray<FormKey>;
const agencySchema = settingsFormSchema.pick({ parentAgency: true, agencyShortName: true, agencyName: true });
const quotaSchema = settingsFormSchema.pick({ dailyReportThresholdDays: true, fieldPresenceHours: true, guestQuotaPercent: true, badgeQuotaPercent: true });

const SECTIONS = {
  agency: { title: 'Thông tin đơn vị', subtitle: 'In ở đầu mọi văn bản, bản in và báo cáo.', icon: 'landmark', fields: AGENCY_FIELDS, schema: agencySchema, save: 'Lưu thông tin đơn vị', saved: 'Đã lưu thông tin đơn vị.' },
  quotas: { title: 'Tham số định mức và báo cáo', subtitle: 'Áp dụng cho mọi sự kiện, kể cả sự kiện đã tạo.', icon: 'settings', fields: QUOTA_FIELDS, schema: quotaSchema, save: 'Lưu tham số', saved: 'Đã lưu tham số. Mọi sự kiện dùng giá trị mới.' },
} as const;
export type SettingsSection = keyof typeof SECTIONS;

/**
 * One section of the settings form with its own save. Keyed by its own values, so saving the other section (which
 * bumps settings.version) keeps what is typed here, while a change to these fields, by you or anyone, refills it.
 */
export function SettingsForm({ settings, section }: { settings: SystemSettings; section: SettingsSection }) {
  const { fields } = SECTIONS[section];
  return <SettingsSectionForm key={fields.map((f) => String(settings[f])).join('\u0000')} settings={settings} section={section} />;
}

function SettingsSectionForm({ settings, section }: { settings: SystemSettings; section: SettingsSection }) {
  const run = useCommand();
  const toast = useToast();
  const meta = SECTIONS[section];
  const fields: ReadonlyArray<FormKey> = meta.fields;
  const schema: z.ZodType<Partial<SettingsForm>, Partial<SettingsForm>> = meta.schema;
  const form = useZodForm(schema, { defaultValues: Object.fromEntries(fields.map((f) => [f, settings[f]])) });

  const submit = async (values: Partial<SettingsForm>) => {
    const patch: SettingsPatch = Object.fromEntries(fields.filter((f) => values[f] !== settings[f]).map((f) => [f, values[f]]));
    if (Object.keys(patch).length === 0) {
      toast.info('Chưa có thay đổi nào để lưu.');
      return;
    }
    await run('core.settings.update', { version: settings.version, patch }, { success: meta.saved });
  };
  const number = (field: keyof typeof SETTINGS_LIMITS) => {
    const [min, max] = SETTINGS_LIMITS[field];
    return (
      <FormField label={SETTINGS_FIELDS[field].label} name={field} required suffix={SETTINGS_FIELDS[field].unit} hint={`Tính theo ${SETTINGS_FIELDS[field].hint}, từ ${min} đến ${max}.`}>
        <NumberInput name={field} min={min} max={max} step={1} />
      </FormField>
    );
  };

  const save = (
    <div className="flex justify-end">
      <Button type="submit" icon="check" loading={form.formState.isSubmitting}>{meta.save}</Button>
    </div>
  );

  if (section === 'quotas') {
    // The page header names the page; the card holds two groups that mean something on their own.
    return (
      <Form form={form} onSubmit={submit} className="rounded-card border border-line bg-surface shadow-card">
        <fieldset className="grid gap-4 p-5 md:grid-cols-2">
          <legend className="float-left mb-1 w-full md:col-span-2">
            <span className="block text-md font-semibold text-ink">Báo cáo và hiện trường</span>
            <span className="block text-xs text-ink-muted">Khi nào sự kiện chuyển sang báo cáo hằng ngày, và cán bộ phải có mặt trước bao lâu.</span>
          </legend>
          {number('dailyReportThresholdDays')}
          {number('fieldPresenceHours')}
        </fieldset>
        <fieldset className="grid gap-4 border-t border-line p-5 md:grid-cols-2">
          <legend className="float-left mb-1 w-full md:col-span-2">
            <span className="block text-md font-semibold text-ink">Tỷ lệ tối thiểu</span>
            <span className="block text-xs text-ink-muted">So với số khách dự kiến của sự kiện, để danh sách mời và số thẻ in đủ dự phòng.</span>
          </legend>
          {number('guestQuotaPercent')}
          {number('badgeQuotaPercent')}
        </fieldset>
        <div className="border-t border-line px-5 py-3.5">{save}</div>
      </Form>
    );
  }

  return (
    <SectionCard title={meta.title} subtitle={meta.subtitle} icon={meta.icon}>
      <Form form={form} onSubmit={submit} className="grid gap-4 md:grid-cols-2">
        {section === 'agency' ? (
          <>
            <FormField label={SETTINGS_FIELDS.parentAgency.label} name="parentAgency" required hint="Dòng trên cùng của quốc hiệu trên văn bản.">
              <TextInput name="parentAgency" />
            </FormField>
            <FormField label={SETTINGS_FIELDS.agencyShortName.label} name="agencyShortName" required hint="Dùng trong số ký hiệu văn bản và tiêu đề ứng dụng.">
              <TextInput name="agencyShortName" />
            </FormField>
            <div className="md:col-span-2">
              <FormField label={SETTINGS_FIELDS.agencyName.label} name="agencyName" required>
                <TextInput name="agencyName" />
              </FormField>
            </div>
          </>
        ) : (
          null
        )}
        <div className="md:col-span-2">{save}</div>
      </Form>
    </SectionCard>
  );
}

const KIND_OPTIONS = HOLIDAY_KINDS.map((k) => ({ value: k, label: HOLIDAY_KIND_LABELS[k] }));

export function HolidaysEditor({ year, years, canEdit }: { year: number; years: ReadonlyArray<number>; canEdit: boolean }) {
  const { holidays } = useAppContext();
  const run = useCommand();
  const dialogs = useDialogs();
  const [adding, setAdding] = useState(false);
  const ofYear = holidays.filter((h) => h.date.startsWith(`${year}-`)).sort((a, b) => a.date.localeCompare(b.date));
  const count = (y: number) => holidays.filter((h) => h.date.startsWith(`${y}-`)).length;

  const replace = (next: ReadonlyArray<Holiday>, success: string) => run('core.holidays.saveYear', { year, expected: ofYear, holidays: next }, { success });
  const remove = async (h: Holiday) => {
    const ok = await dialogs.confirm({
      title: `Xóa ${HOLIDAY_KIND_LABELS[h.kind].toLowerCase()} ${formatVNDate(h.date)}?`,
      text: `"${h.name}" không còn được tính khi đếm ngày làm việc. Hạn chót của các bước việc quanh ngày này sẽ được tính lại.`,
      confirmLabel: 'Xóa ngày',
      tone: 'danger',
    });
    if (ok) await replace(ofYear.filter((x) => x.date !== h.date), `Đã xóa ${h.name} (${formatVNDate(h.date)})`);
  };

  const columns: Column<Holiday>[] = [
    { id: 'date', header: 'Ngày', sortValue: (h) => h.date, cell: (h) => <span className="tabular-nums">{formatVNDate(h.date, { weekday: true })}</span> },
    { id: 'name', header: 'Tên', cell: (h) => h.name },
    { id: 'kind', header: 'Loại', hideOnMobile: true, cell: (h) => <Badge tone={h.kind === 'holiday' ? 'rose' : 'blue'}>{HOLIDAY_KIND_LABELS[h.kind]}</Badge> },
    ...(canEdit ? [{ id: 'actions', header: 'Thao tác', align: 'right' as const, cell: (h: Holiday) => <IconButton icon="trash" tone="red" label={`Xóa ${h.name} ${formatVNDate(h.date)}`} onClick={() => void remove(h)} /> }] : []),
  ];

  // The page header says what this is; the page is the year picker, the add button, one caution and the table.
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LinkTabs label="Năm" variant="segmented" activeId={String(year)} items={years.map((y) => ({ id: String(y), label: String(y), count: count(y), href: `/admin/settings/holidays?year=${y}` }))} />
        {canEdit && <Button icon="plus" onClick={() => setAdding(true)}>Thêm ngày</Button>}
      </div>
      <Alert tone={canEdit ? 'warning' : 'info'}>
        Tết Nguyên đán, Giỗ Tổ Hùng Vương, ngày nghỉ bù và ngày làm bù do Chính phủ công bố hằng năm; nhập ngay khi có thông báo để hạn chót quanh Tết được tính đúng.
        {canEdit && ' Mỗi thay đổi ở đây làm thay đổi hạn chót và số ngày đếm ngược của các sự kiện đã có.'}
      </Alert>
      <DataTable rows={ofYear} columns={columns} rowKey={(h) => h.date} empty={{ icon: 'calendar', title: `Chưa có ngày nghỉ nào trong năm ${year}`, text: canEdit ? 'Bấm "Thêm ngày" để nhập lịch nghỉ của năm.' : undefined }} />
      {adding && (
        <HolidayDialog
          year={year}
          onClose={() => setAdding(false)}
          onSave={async (h) => {
            if (ofYear.some((x) => x.date === h.date)) return `Ngày ${formatVNDate(h.date)} đã có trong danh sách`;
            const saved = await replace([...ofYear, h], `Đã thêm ${h.name} (${formatVNDate(h.date)})`);
            if (saved !== undefined) setAdding(false);
            return null;
          }}
        />
      )}
    </div>
  );
}

type HolidayForm = z.output<typeof holidayFields>;
function HolidayDialog({ year, onClose, onSave }: { year: number; onClose: () => void; onSave: (h: Holiday) => Promise<string | null> }) {
  const form = useZodForm(holidayFields, { defaultValues: { date: '' as IsoDate, name: '', kind: 'holiday' } });
  const submit = async (h: HolidayForm) => {
    if (!h.date.startsWith(`${year}-`)) return form.setError('date', { message: `Chọn một ngày trong năm ${year}` });
    const clash = await onSave(h);
    if (clash) form.setError('date', { message: clash });
  };
  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} size="sm" icon="calendar" title={`Thêm ngày nghỉ năm ${year}`}>
      <Form form={form} onSubmit={submit} className="space-y-4">
        <FormField label="Ngày" name="date" required>
          <DateInput name="date" min={`${year}-01-01` as IsoDate} max={`${year}-12-31` as IsoDate} />
        </FormField>
        <FormField label="Tên ngày nghỉ" name="name" required>
          <TextInput name="name" placeholder="Ví dụ: Tết Nguyên đán" />
        </FormField>
        <FormField label="Loại" name="kind" required hint="Ngày làm bù là Thứ Bảy hoặc Chủ Nhật được tính là ngày làm việc.">
          <Select name="kind" options={KIND_OPTIONS} />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="check" loading={form.formState.isSubmitting}>Lưu ngày</Button>
        </div>
      </Form>
    </Dialog>
  );
}

const DEPARTMENT_COLUMNS: Column<(typeof DEPARTMENTS)[number]>[] = [
  { id: 'name', header: 'Phòng ban', cell: (d) => <span className="font-semibold text-ink">{d.name}</span> },
  { id: 'duty', header: 'Nhiệm vụ chính', hideOnMobile: true, cell: (d) => d.duty },
  { id: 'chair', header: 'Chủ trì sự kiện', cell: (d) => (d.canChairEvents ? 'Có' : <span className="text-ink-muted">Không, chỉ đạo chung</span>) },
];

/** Read-only: the departments are fixed by the Centre's structure (sce_tcsk_departments). */
export function DepartmentsCard() {
  return (
    <SectionCard title="Phòng ban" subtitle="Cố định theo cơ cấu Trung tâm. Gán phòng ban cho cán bộ ở trang Tài khoản." icon="building">
      <DataTable rows={DEPARTMENTS} columns={DEPARTMENT_COLUMNS} rowKey={(d) => d.code} empty={{ icon: 'building', title: 'Chưa có phòng ban' }} />
    </SectionCard>
  );
}
