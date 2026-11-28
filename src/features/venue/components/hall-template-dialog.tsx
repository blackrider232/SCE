'use client';

import { useState } from 'react';
import { useFieldArray, useWatch } from 'react-hook-form';
import { Alert, Button, Dialog, Form, FormField, IconButton, NumberInput, Select, Textarea, TextInput, useDialogs, useZodForm } from '@/components/ui';
import { newId } from '@/core/brand';
import { useCommand } from '@/core/commands';
import type { HallTemplate, HallZone } from '../contract';
import { formatCount, nextZone, normalizeHallLayoutConfig, resizeSeatLayout } from '../domain/halls';
import { hallTemplateDraftSchema, type HallTemplateDraft } from '../domain/schemas';
import { HallCinemaMap } from './hall-cinema-map';
import { HallFixturesEditor } from './hall-fixtures-editor';
import { HallSeatLayoutEditor } from './hall-seat-layout-editor';

/** Neutral physical zones a new template starts with (delegate groups are partitioned per event). */
const NEW_TEMPLATE_ZONES: ReadonlyArray<HallZone> = [
  { key: 'A', name: 'Khu A', prefix: 'A-', seatCount: 18, color: 'slate', assignedGroup: 'all', vipZone: false, floor: 1 },
  { key: 'B', name: 'Khu B', prefix: 'B-', seatCount: 20, color: 'slate', assignedGroup: 'all', vipZone: false, floor: 1 },
  { key: 'C', name: 'Khu C', prefix: 'C-', seatCount: 20, color: 'slate', assignedGroup: 'all', vipZone: false, floor: 1 },
];

const neutralZone = (z: HallZone): HallZone => ({
  ...z,
  color: 'slate',
  assignedGroup: 'all',
  vipZone: false,
  floor: z.floor ?? 1,
  seatLayout: resizeSeatLayout(z.seatLayout, z.seatCount),
});

export function HallTemplateDialog({ template, onClose }: { template: HallTemplate | null; onClose: () => void }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);
  const initialZones = template ? template.zones.map(neutralZone) : NEW_TEMPLATE_ZONES.map(neutralZone);
  const initialLayout = normalizeHallLayoutConfig(template?.layoutConfig, initialZones);

  const form = useZodForm(hallTemplateDraftSchema, {
    defaultValues: template
      ? { name: template.name, location: template.location, description: template.description, zones: initialZones, layoutConfig: initialLayout }
      : { name: '', location: '', description: '', zones: initialZones, layoutConfig: initialLayout },
  });
  const zones = useFieldArray({ control: form.control, name: 'zones' });
  const watched = useWatch({ control: form.control, name: 'zones' }) ?? [];
  const watchedLayout = useWatch({ control: form.control, name: 'layoutConfig' });
  const layoutConfig = normalizeHallLayoutConfig(watchedLayout, watched);
  const capacity = watched.reduce((sum, z) => sum + (Number(z?.seatCount) || 0), 0);
  const floorOptions = layoutConfig.floors.map((f) => ({ value: String(f.level), label: f.name }));

  const removeZone = async (i: number) => {
    if (zones.fields.length <= 1) return dialogs.alert({ title: 'Lưu ý', text: 'Hội trường phải có ít nhất 1 phân khu.' });
    zones.remove(i);
  };

  const handleFloorCountChange = (maxFloor: number) => {
    const current = form.getValues('zones') ?? [];
    current.forEach((z, idx) => {
      if ((z.floor ?? 1) > maxFloor) {
        form.setValue(`zones.${idx}.floor`, maxFloor, { shouldDirty: true, shouldValidate: true });
      }
    });
  };

  const submit = async (draft: HallTemplateDraft) => {
    const cleanDraft: HallTemplateDraft = {
      ...draft,
      zones: draft.zones.map(neutralZone),
      layoutConfig: normalizeHallLayoutConfig(draft.layoutConfig, draft.zones),
    };
    const done = template
      ? await run('venue.updateHallTemplate', { id: template.id, version: template.version, draft: cleanDraft }, { success: `Đã lưu hội trường mẫu: ${cleanDraft.name}` })
      : await run('venue.createHallTemplate', { id: newId<'HallTemplate'>(), draft: cleanDraft }, { success: `Đã lưu hội trường mẫu: ${cleanDraft.name}` });
    if (done) onClose();
  };

  return (
    <Dialog open onClose={onClose} dirty={form.formState.isDirty} size="3xl" icon="building"
      title={template ? `Chỉnh sửa hội trường mẫu: ${template.name}` : 'Thêm hội trường mẫu mới'}
      subtitle="Thiết lập cấu trúc vật lý: số tầng, vị trí Backdrop / Màn LED / Màn phụ / Standee và các dãy ghế.">
      <Form form={form} onSubmit={submit} className="space-y-4">
        <Alert tone="info">
          Hội trường mẫu chỉ lưu sơ đồ vật lý, số tầng và vị trí thiết bị. Cán bộ phụ trách sự kiện sẽ phân chia khu vực đại biểu và khu VIP khi sắp xếp chỗ ngồi.
        </Alert>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FormField label="Tên hội trường mẫu" name="name" required>
              <TextInput name="name" placeholder="Ví dụ: Trung tâm Hội nghị Quốc gia (NCC)" />
            </FormField>
          </div>
          <FormField label="Địa chỉ / vị trí địa lý" name="location"><TextInput name="location" /></FormField>
          <FormField label="Mô tả & quy chuẩn hội trường" name="description"><Textarea name="description" rows={2} /></FormField>
        </div>

        <HallFixturesEditor
          value={layoutConfig}
          onChange={(next) => form.setValue('layoutConfig', next, { shouldDirty: true, shouldValidate: true })}
          onFloorCountChange={handleFloorCountChange}
        />

        <details className="rounded-control border border-line bg-surface-2 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-ink select-none">
            Xem trước &amp; kéo thả thiết bị trực tiếp trên Sơ đồ Hội trường (Kiểu rạp chiếu phim)
          </summary>
          <div className="pt-3">
            <HallCinemaMap
              hall={{
                zones: watched.map((z) => ({ ...neutralZone(z as HallZone) })),
                layoutConfig,
              }}
              mode="fixtures"
              selectedFixtureId={selectedFixtureId}
              onSelectFixture={setSelectedFixtureId}
              onMoveFixture={(id, x, y) => {
                const updated = layoutConfig.fixtures.map((f) => (f.id === id ? { ...f, x, y } : f));
                form.setValue('layoutConfig', { ...layoutConfig, fixtures: updated }, { shouldDirty: true, shouldValidate: true });
              }}
            />
          </div>
        </details>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <h3 className="flex-1 text-sm font-bold text-ink">Thiết kế khối ghế vật lý & số ghế</h3>
          <span className="text-sm text-ink-muted" aria-live="polite">Tổng {formatCount(capacity)} ghế, {zones.fields.length} khu</span>
          <Button variant="secondary" icon="plus" onClick={() => zones.append(nextZone(form.getValues('zones') ?? []))}>Thêm khu vực</Button>
        </div>
        <ol className="space-y-3">
          {zones.fields.map((field, i) => {
            const zFloor = watched[i]?.floor ?? field.floor ?? 1;
            const zoneData = {
              ...(watched[i] ?? field),
              floor: zFloor,
              seatLayout: resizeSeatLayout(watched[i]?.seatLayout ?? field.seatLayout, Number(watched[i]?.seatCount ?? field.seatCount)),
            };
            return (
              <li key={field.id}>
                <fieldset className="rounded-control border border-line p-3">
                  <legend className="px-1 text-sm font-semibold text-ink-2">Khu {i + 1}</legend>
                  <div className="grid gap-3 sm:grid-cols-12 items-end">
                    <div className={layoutConfig.floors.length > 1 ? 'sm:col-span-5' : 'sm:col-span-7'}>
                      <FormField label="Tên khối / dãy ghế" name={`zones.${i}.name`} required>
                        <TextInput name={`zones.${i}.name`} placeholder="Tên khu vật lý (vd: Khu A – Tầng 1)" />
                      </FormField>
                    </div>
                    <div className="sm:col-span-2">
                      <FormField label="Tiền tố mã ghế" name={`zones.${i}.prefix`} required>
                        <TextInput name={`zones.${i}.prefix`} placeholder="Mã (vd: A-)" />
                      </FormField>
                    </div>
                    <div className="sm:col-span-2">
                      <FormField label="Số ghế" name={`zones.${i}.seatCount`} required>
                        <NumberInput name={`zones.${i}.seatCount`} min={1} max={500} />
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
                    <div className="flex items-end justify-end sm:col-span-1">
                      <IconButton icon="trash" tone="red" label={`Xóa khu ${i + 1}`} onClick={() => void removeZone(i)} />
                    </div>
                    <div className="sm:col-span-12">
                      <details className="rounded-control border border-dashed border-line bg-surface-2 px-3 py-2">
                        <summary className="cursor-pointer text-xs font-medium text-ink-2 select-none">
                          Sắp xếp lưới ghế ({zoneData.seatCount} ghế · {zoneData.seatLayout.columns} cột)
                        </summary>
                        <div className="pt-2">
                          <HallSeatLayoutEditor
                            zone={zoneData}
                            onLayoutChange={(seatLayout) => form.setValue(`zones.${i}.seatLayout`, seatLayout, { shouldDirty: true, shouldValidate: true })}
                            onSeatCountChange={(seatCount, seatLayout) => {
                              form.setValue(`zones.${i}.seatCount`, seatCount, { shouldDirty: true, shouldValidate: true });
                              form.setValue(`zones.${i}.seatLayout`, seatLayout, { shouldDirty: true, shouldValidate: true });
                            }}
                          />
                        </div>
                      </details>
                    </div>
                  </div>
                </fieldset>
              </li>
            );
          })}
        </ol>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="check" loading={form.formState.isSubmitting}>Lưu hội trường</Button>
        </div>
      </Form>
    </Dialog>
  );
}
