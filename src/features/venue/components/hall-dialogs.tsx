'use client';

import { useState } from 'react';
import { useFieldArray, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
  Alert, Badge, Button, Checkbox, Dialog, Form, FormField, IconButton, NumberInput, RadioGroup, Select, Tabs, TextInput, useDialogs, useZodForm,
} from '@/components/ui';
import { useCommand } from '@/core/commands';
import { isAttending } from '@/core/vocab';
import type { EventHall, HallLayoutConfig, HallTemplate, HallZone, SeatAssignment } from '../contract';
import { AUTO_ASSIGN_MODES, type AutoAssignMode, type AutoAssignSummary } from '../domain/auto-assign';
import {
  formatCount, hallCapacity, nextZone, normalizeHallLayoutConfig, orphanSeats, remapSeats, resizeSeatLayout,
  splitZone, suggestedColorForGroup, ZONE_COLOR_VALUES, ZONE_COLORS, ZONE_GROUP_VALUES, ZONE_GROUPS, type ZoneGroup,
} from '../domain/halls';
import { hallLayoutConfigSchema, SEAT_POLICIES, zonesSchema, type SeatPolicy } from '../domain/schemas';
import { HallFixturesEditor } from './hall-fixtures-editor';
import { fixtureSummary } from './hall-schematic';
import type { EventRef, SeatGuestView } from './screen-types';
import { ZoneBadge } from './zone-badge';

const footer = (onClose: () => void, submit: string, busy: boolean, disabled = false) => (
  <div className="flex justify-end gap-2">
    <Button variant="secondary" onClick={onClose}>Hủy</Button>
    <Button type="submit" icon="check" loading={busy} disabled={disabled}>{submit}</Button>
  </div>
);

const hallChoice = z.object({ templateId: z.string({ error: 'Chọn hội trường' }).min(1, 'Chọn hội trường'), seats: z.enum(SEAT_POLICIES) });

/**
 * Choose or change the event's hall (m4b §1.7). With seats already assigned, the two choices the legacy confirm
 * promised and never offered are real, and each shows how many guests keep or lose their seat (m4b BUG-05).
 */
export function ChangeHallDialog({ event, hall, templates, seats, onClose }: {
  event: EventRef; hall: EventHall | null; templates: ReadonlyArray<HallTemplate>; seats: ReadonlyArray<SeatAssignment>; onClose: () => void;
}) {
  const run = useCommand();
  const options = templates.map((t) => ({ value: t.id as string, label: `${t.name} (${formatCount(hallCapacity(t.zones))} chỗ)` }));
  const form = useZodForm(hallChoice, { defaultValues: { templateId: hall?.templateId ?? '', seats: 'remap' } });
  const [templateId, policy] = useWatch({ control: form.control, name: ['templateId', 'seats'] });
  const chosen = templates.find((t) => t.id === templateId);
  const chosenLayout = chosen ? normalizeHallLayoutConfig(chosen.layoutConfig, chosen.zones) : null;
  const kept = chosen ? (hall ? remapSeats(hall.zones, chosen.zones, seats).kept.length : seats.length - orphanSeats(chosen, seats).length) : 0;

  const submit = async ({ templateId: id, seats: how }: { templateId: string; seats: SeatPolicy }) => {
    const t = templates.find((x) => x.id === id)!;
    const done = await run('venue.setEventHall', { eventId: event.id, version: hall?.version ?? null, templateId: t.id, seats: how }, { success: `Đã chuyển sang ${t.name}` });
    if (done) onClose();
  };

  return (
    <Dialog open onClose={onClose} size="lg" icon="building" title={hall ? 'Đổi hội trường cho sự kiện' : 'Chọn hội trường cho sự kiện'}
      subtitle="Sự kiện sao chép cấu trúc vật lý, số tầng và thiết bị của hội trường mẫu; cán bộ sự kiện tự phân chia khu vực đại biểu sau đó.">
      <Form form={form} onSubmit={submit} className="space-y-4">
        <FormField label="Hội trường" name="templateId" required>
          <Select name="templateId" options={options} placeholder="Chọn hội trường mẫu" />
        </FormField>
        {chosen && chosenLayout && (
          <div className="space-y-2 rounded-control border border-line bg-surface-2 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2 text-ink-2">
              <span>Sức chứa: <strong className="text-ink">{formatCount(hallCapacity(chosen.zones))} ghế</strong> ({chosen.zones.length} khối ghế)</span>
              {chosenLayout.floors.length > 1 && <Badge tone="purple" icon="layers">{chosenLayout.floors.length} tầng</Badge>}
            </div>
            <p className="text-xs text-ink-muted">{fixtureSummary(chosenLayout.fixtures)}</p>
            <ul className="flex flex-wrap gap-2">{chosen.zones.map((z) => <li key={z.key}><ZoneBadge zone={z} /></li>)}</ul>
          </div>
        )}
        {seats.length > 0 && (
          <RadioGroup<SeatPolicy> name="seats" label={`${seats.length} đại biểu đã được xếp chỗ`} options={[
            { value: 'remap', label: 'Giữ nguyên vị trí cũ', description: chosen ? `Giữ cùng khu và số ghế khi hội trường mới còn ghế đó: ${kept} giữ chỗ, ${seats.length - kept} phải xếp lại.` : 'Giữ cùng khu và số ghế khi hội trường mới còn ghế đó.' },
            { value: 'release', label: 'Hủy xếp chỗ để phân chia lại từ đầu', description: `Cả ${seats.length} đại biểu trở về chưa xếp chỗ.` },
          ]} />
        )}
        {chosen && seats.length > 0 && (policy === 'release' || kept < seats.length) && (
          <Alert tone="warning">{policy === 'release' ? seats.length : seats.length - kept} đại biểu sẽ trở về chưa xếp chỗ. Có thể hoàn tác ngay sau khi chuyển.</Alert>
        )}
        {footer(onClose, hall ? 'Đồng ý chuyển hội trường' : 'Chọn hội trường', form.formState.isSubmitting)}
      </Form>
    </Dialog>
  );
}

const COLOR_OPTIONS = ZONE_COLOR_VALUES.map((value) => ({ value, label: ZONE_COLORS[value].label }));
const GROUP_OPTIONS = ZONE_GROUP_VALUES.map((value) => ({ value, label: ZONE_GROUPS[value].long }));

const eventHallConfigSchema = z.object({
  zones: zonesSchema,
  layoutConfig: hallLayoutConfigSchema,
});

/**
 * "Phân khu & bố trí hội trường": officers partition delegate groups per zone, split/add/remove zones,
 * and customize floors (1 or 2 floors) and equipment fixtures (Backdrop, LED, Side screen, Standee).
 */
export function ZonesDialog({ event, hall, template, seats, onClose }: {
  event: EventRef; hall: EventHall; template: HallTemplate | null; seats: ReadonlyArray<SeatAssignment>; onClose: () => void;
}) {
  const run = useCommand();
  const dialogs = useDialogs();
  const [tab, setTab] = useState<'zones' | 'fixtures'>('zones');
  const initialZones = hall.zones.map((z) => ({ ...z, floor: z.floor ?? 1, seatLayout: resizeSeatLayout(z.seatLayout, z.seatCount) }));
  const initialLayout = normalizeHallLayoutConfig(hall.layoutConfig, initialZones);

  const form = useZodForm(eventHallConfigSchema, {
    defaultValues: { zones: initialZones, layoutConfig: initialLayout },
  });
  const zoneArray = useFieldArray({ control: form.control, name: 'zones' });
  const watchedZones = useWatch({ control: form.control, name: 'zones' }) ?? [];
  const watchedLayout = useWatch({ control: form.control, name: 'layoutConfig' });
  const layoutConfig = normalizeHallLayoutConfig(watchedLayout, watchedZones);
  const floorOptions = layoutConfig.floors.map((f) => ({ value: String(f.level), label: f.name }));
  const totalSeats = watchedZones.reduce((sum, z) => sum + (Number(z?.seatCount) || 0), 0);

  const handleGroupChange = (index: number, nextGroup: ZoneGroup) => {
    form.setValue(`zones.${index}.assignedGroup`, nextGroup, { shouldDirty: true, shouldValidate: true });
    form.setValue(`zones.${index}.color`, suggestedColorForGroup(nextGroup), { shouldDirty: true, shouldValidate: true });
    if (nextGroup === 'VIP') {
      form.setValue(`zones.${index}.vipZone`, true, { shouldDirty: true, shouldValidate: true });
    } else if (form.getValues(`zones.${index}.vipZone`)) {
      form.setValue(`zones.${index}.vipZone`, false, { shouldDirty: true, shouldValidate: true });
    }
  };

  const handleSplit = (index: number) => {
    const current = form.getValues('zones') ?? [];
    const target = current[index];
    if (!target || target.seatCount < 2) return;
    form.setValue('zones', splitZone(current, index), { shouldDirty: true, shouldValidate: true });
  };

  const handleRemove = async (index: number) => {
    if (zoneArray.fields.length <= 1) {
      return dialogs.alert({ title: 'Lưu ý', text: 'Hội trường phải có ít nhất 1 phân khu.' });
    }
    zoneArray.remove(index);
  };

  const handleFloorCountChange = (maxFloor: number) => {
    const current = form.getValues('zones') ?? [];
    current.forEach((z, idx) => {
      if ((z.floor ?? 1) > maxFloor) {
        form.setValue(`zones.${idx}.floor`, maxFloor, { shouldDirty: true, shouldValidate: true });
      }
    });
  };

  const resetToTemplate = () => {
    if (!template) return;
    const tplZones = template.zones.map((z) => ({ ...z, floor: z.floor ?? 1, seatLayout: resizeSeatLayout(z.seatLayout, z.seatCount) }));
    const tplLayout = normalizeHallLayoutConfig(template.layoutConfig, tplZones);
    form.reset({ zones: tplZones, layoutConfig: tplLayout });
  };

  const submit = async ({ zones, layoutConfig: nextLayout }: { zones: ReadonlyArray<HallZone>; layoutConfig: HallLayoutConfig }) => {
    const orphans = orphanSeats({ zones }, seats);
    if (orphans.length > 0) {
      const ok = await dialogs.confirm({
        title: 'Thay đổi làm giải phóng ghế đã xếp?',
        text: `${orphans.length} đại biểu đang ngồi ghế sẽ không còn (${orphans.map((s) => s.seatCode).join(', ')}) và trở về chưa xếp chỗ.`,
        confirmLabel: 'Đồng ý cập nhật',
        cancelLabel: 'Hủy',
        tone: 'danger',
      });
      if (!ok) return;
    }
    const normalizedLayout = normalizeHallLayoutConfig(nextLayout, zones);
    const done = await run(
      'venue.updateEventZones',
      { eventId: event.id, version: hall.version, zones, layoutConfig: normalizedLayout, releaseOrphans: orphans.length > 0 },
      { success: 'Đã lưu phân khu đại biểu và bố trí hội trường!' },
    );
    if (done) onClose();
  };

  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} size="3xl" icon="layers" title="Phân khu đại biểu & bố trí hội trường"
      subtitle="Cán bộ phụ trách phân chia khu vực cho từng nhóm đại biểu, tách/thêm khu và tùy chỉnh 2 tầng, Backdrop, Màn LED, Màn phụ, Standee.">
      <Form form={form} onSubmit={submit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs
            variant="segmented"
            value={tab}
            onChange={(v) => setTab(v as 'zones' | 'fixtures')}
            items={[
              { id: 'zones', label: `Phân khu đại biểu (${zoneArray.fields.length})` },
              { id: 'fixtures', label: `Tầng & Thiết bị (${layoutConfig.fixtures.length})` },
            ]}
          />
          <span className="text-sm text-ink-muted" aria-live="polite">
            Tổng {formatCount(totalSeats)} ghế · {layoutConfig.floors.length} tầng
          </span>
        </div>

        <div className={tab === 'zones' ? 'space-y-3' : 'hidden'}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-muted">
              Chọn nhóm đại biểu ưu tiên cho từng khu, tách một khu lớn thành nhiều khu nhỏ hoặc thêm khu mới nếu cần.
            </p>
            <Button type="button" variant="secondary" icon="plus"
              onClick={() => zoneArray.append(nextZone(form.getValues('zones') ?? []))}>
              Thêm phân khu
            </Button>
          </div>
          <ol className="space-y-3">
            {zoneArray.fields.map((field, i) => {
              const currentZone = watchedZones[i] ?? field;
              const zFloor = currentZone.floor ?? 1;
              return (
                <li key={field.id}>
                  <fieldset className="rounded-control border border-line p-3">
                    <legend className="px-1 text-sm font-semibold text-ink-2">
                      Khu {i + 1} · Tiền tố: <span className="font-mono">{currentZone.prefix}</span>
                    </legend>
                    <div className="grid gap-3 sm:grid-cols-12 items-end">
                      <div className="sm:col-span-5">
                        <FormField label="Tên khu" name={`zones.${i}.name`} required>
                          <TextInput name={`zones.${i}.name`} />
                        </FormField>
                      </div>
                      <div className="sm:col-span-2">
                        <FormField label="Tiền tố ghế" name={`zones.${i}.prefix`} required>
                          <TextInput name={`zones.${i}.prefix`} placeholder="A-" />
                        </FormField>
                      </div>
                      <div className="sm:col-span-2">
                        <FormField label="Số ghế" name={`zones.${i}.seatCount`} required>
                          <NumberInput name={`zones.${i}.seatCount`} min={1} max={500} />
                        </FormField>
                      </div>
                      <div className="sm:col-span-3">
                        <FormField label="Màu khu" name={`zones.${i}.color`}>
                          <Select name={`zones.${i}.color`} options={COLOR_OPTIONS} />
                        </FormField>
                      </div>

                      <div className={layoutConfig.floors.length > 1 ? 'sm:col-span-5' : 'sm:col-span-7'}>
                        <FormField label="Chỉ định nhóm đại biểu ưu tiên" name={`zones.${i}.assignedGroup`}>
                          <Select
                            name={`zones.${i}.assignedGroup`}
                            options={GROUP_OPTIONS}
                            value={currentZone.assignedGroup}
                            onChange={(v) => handleGroupChange(i, v as ZoneGroup)}
                          />
                        </FormField>
                      </div>
                      {layoutConfig.floors.length > 1 && (
                        <div className="sm:col-span-2">
                          <FormField label="Tầng" name={`zones.${i}.floor`}>
                            <Select
                              name={`zones.${i}.floor`}
                              options={floorOptions}
                              value={String(zFloor)}
                              onChange={(v) => form.setValue(`zones.${i}.floor`, Number(v), { shouldDirty: true, shouldValidate: true })}
                            />
                          </FormField>
                        </div>
                      )}
                      <div className="sm:col-span-3">
                        <Checkbox name={`zones.${i}.vipZone`} label="Khu VIP" description="In biển tên chữ A" />
                      </div>
                      <div className="sm:col-span-2 flex items-center justify-end gap-1">
                        <Button type="button" variant="ghost" disabled={(currentZone.seatCount ?? 0) < 2} onClick={() => handleSplit(i)}>
                          Tách khu
                        </Button>
                        <IconButton icon="trash" tone="red" label={`Xóa khu ${i + 1}`} onClick={() => void handleRemove(i)} />
                      </div>
                    </div>
                  </fieldset>
                </li>
              );
            })}
          </ol>
        </div>

        <div className={tab === 'fixtures' ? 'space-y-3' : 'hidden'}>
          <HallFixturesEditor
            value={layoutConfig}
            onChange={(next) => form.setValue('layoutConfig', next, { shouldDirty: true, shouldValidate: true })}
            onFloorCountChange={handleFloorCountChange}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
          <Button type="button" variant="ghost" icon="refresh" disabled={template === null} onClick={resetToTemplate}>
            Khôi phục về mẫu gốc
          </Button>
          <span className="flex-1" />
          <Button type="button" variant="secondary" onClick={onClose}>Đóng</Button>
          <Button type="submit" icon="check" loading={form.formState.isSubmitting}>Lưu phân khu & bố trí</Button>
        </div>
        {template === null && <p className="text-xs text-ink-muted">Hội trường mẫu gốc không còn trong danh mục nên không khôi phục trực tiếp tại đây.</p>}
      </Form>
    </Dialog>
  );
}

/** "Tự động xếp chỗ": keeps seated guests unless asked otherwise (m4b BUG-03) and reports the final count per zone (BUG-10). */
export function AutoAssignDialog({ event, hall, guests, seats, onClose }: {
  event: EventRef; hall: EventHall; guests: ReadonlyArray<SeatGuestView>; seats: ReadonlyArray<SeatAssignment>; onClose: () => void;
}) {
  const run = useCommand();
  const form = useZodForm(z.object({ mode: z.enum(AUTO_ASSIGN_MODES) }), { defaultValues: { mode: 'fill-empty' } });
  const [result, setResult] = useState<AutoAssignSummary | null>(null);
  const attending = guests.filter((g) => isAttending(g.rsvpStatus));
  const seated = new Set(seats.map((s) => s.guestId));
  const waiting = attending.filter((g) => !seated.has(g.id)).length;

  const submit = async ({ mode }: { mode: AutoAssignMode }) => {
    const done = await run('venue.autoAssign', { eventId: event.id, mode }, { success: 'Đã tự động xếp chỗ' });
    if (done) setResult(done);
  };

  if (result) {
    return (
      <Dialog open onClose={onClose} size="lg" icon="check" title="Xếp chỗ thành công" footer={<Button onClick={onClose}>Đóng</Button>}>
        <div className="space-y-3 text-sm">
          <p className="text-ink"><strong>{result.placed}/{result.attending}</strong> đại biểu xác nhận đã có ghế.</p>
          <ul className="space-y-1">
            {result.perZone.map((z) => <li key={z.key} className="flex justify-between gap-2 text-ink-2"><span>{z.name}</span><span className="tabular-nums">{z.assigned}/{z.seats} ghế</span></li>)}
          </ul>
          {result.unplaced > 0
            ? <Alert tone="warning">Còn {result.unplaced} đại biểu chưa xếp được do hết ghế phù hợp trong hội trường. Khu VIP chỉ nhận đại biểu VIP.</Alert>
            : <Alert tone="success">Tất cả đại biểu xác nhận đều đã được xếp ghế theo khu vực.</Alert>}
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={onClose} size="lg" icon="users" title="Tự động xếp chỗ theo khu vực" subtitle="Xếp ngẫu nhiên đại biểu đã xác nhận tham dự vào khu của nhóm mình">
      {attending.length === 0 ? (
        <div className="space-y-4">
          <Alert tone="info" title="Chưa có đại biểu xác nhận">Không có đại biểu nào đã xác nhận tham dự (RSVP) để tự động xếp chỗ. Vui lòng cập nhật trạng thái RSVP trước!</Alert>
          <div className="flex justify-end"><Button variant="secondary" onClick={onClose}>Đóng</Button></div>
        </div>
      ) : (
        <Form form={form} onSubmit={submit} className="space-y-4">
          <ul className="space-y-1 text-sm">
            {hall.zones.map((z) => (
              <li key={z.key} className="flex flex-wrap items-center gap-2"><ZoneBadge zone={z} /><span className="text-ink-2">{z.seatCount} ghế: {ZONE_GROUPS[z.assignedGroup].short}</span></li>
            ))}
          </ul>
          <p className="text-sm text-ink-2">{attending.length} đại biểu xác nhận, {waiting} người chưa có ghế. Khu nhóm được xếp trước khu chung; khu VIP chỉ nhận đại biểu VIP.</p>
          <RadioGroup<AutoAssignMode> name="mode" label="Cách xếp" options={[
            { value: 'fill-empty', label: 'Chỉ xếp người chưa có ghế', description: 'Giữ nguyên mọi chỗ đã xếp, kể cả VIP xếp tay và khách phát sinh.' },
            { value: 'reassign-all', label: 'Xếp lại toàn bộ', description: `Xóa cả ${seats.length} chỗ đã xếp, kể cả VIP xếp tay và khách phát sinh, rồi xếp lại từ đầu.` },
          ]} />
          {footer(onClose, 'Tiến hành xếp chỗ', form.formState.isSubmitting)}
        </Form>
      )}
    </Dialog>
  );
}
