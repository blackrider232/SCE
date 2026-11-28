'use client';

import { useState } from 'react';
import { Button, Dialog } from '@/components/ui';
import { FIXTURE_TYPES } from '../domain/halls';
import { DEFAULT_GENERATOR_SPEC, generateHallDraft, type HallGeneratorSpec } from '../domain/hall-generator';
import type { HallTemplateDraft } from '../domain/schemas';

const fieldCls =
  'h-9 w-full rounded-control border border-control-border bg-surface px-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none';
const areaCls =
  'w-full rounded-control border border-control-border bg-surface px-2.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none';

export function HallGeneratorDialog({
  onClose,
  onGenerate,
}: {
  onClose: () => void;
  onGenerate: (draft: HallTemplateDraft) => void;
}) {
  const [spec, setSpec] = useState<HallGeneratorSpec>(DEFAULT_GENERATOR_SPEC);
  const [error, setError] = useState<string | null>(null);

  const patch = (next: Partial<HallGeneratorSpec>) => {
    setSpec((prev) => ({ ...prev, ...next }));
    if (error) setError(null);
  };

  const numPatch = (key: keyof HallGeneratorSpec, raw: string, min: number, max: number) => {
    const parsed = raw === '' ? 0 : Math.trunc(Number(raw));
    const safe = Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : min;
    patch({ [key]: safe } as Partial<HallGeneratorSpec>);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!spec.name.trim()) {
      setError('Vui lòng nhập tên hội trường mẫu.');
      return;
    }
    onGenerate(generateHallDraft(spec));
  };

  const equipmentFields: ReadonlyArray<{ key: keyof HallGeneratorSpec; label: string }> = [
    { key: 'ledCount', label: FIXTURE_TYPES.led.label },
    { key: 'sideScreenCount', label: FIXTURE_TYPES.side_screen.label },
    { key: 'backdropCount', label: FIXTURE_TYPES.backdrop.label },
    { key: 'speakerCount', label: FIXTURE_TYPES.speaker.label },
    { key: 'standeeCount', label: FIXTURE_TYPES.standee.label },
    { key: 'podiumCount', label: FIXTURE_TYPES.podium.label },
    { key: 'otherCount', label: FIXTURE_TYPES.other.label },
  ];

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      icon="building"
      title="Thêm hội trường mẫu mới"
      subtitle="Nhập quy mô ghế và thiết bị để tự động tạo sơ đồ rạp chiếu phim hình chữ nhật, sau đó kéo thả chỉnh chi tiết trực tiếp."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="gen-hall-name" className="block text-sm font-medium text-ink">
              Tên hội trường <span className="text-danger-ink">*</span>
            </label>
            <input
              id="gen-hall-name"
              type="text"
              className={fieldCls}
              placeholder="Ví dụ: Hội trường Tầng 2 Nhà khách Thành phố"
              value={spec.name}
              onChange={(e) => patch({ name: e.target.value })}
            />
            {error && <p role="alert" className="text-xs text-danger-ink">{error}</p>}
          </div>
          <div className="space-y-1">
            <label htmlFor="gen-hall-location" className="block text-sm font-medium text-ink">Địa chỉ / vị trí</label>
            <input
              id="gen-hall-location"
              type="text"
              className={fieldCls}
              placeholder="Số nhà, phố, phường/xã, TP Hà Nội"
              value={spec.location}
              onChange={(e) => patch({ location: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <span className="block text-sm font-medium text-ink">Cấu trúc tầng</span>
            <div className="flex gap-2">
              <Button type="button" variant={spec.floors === 1 ? 'primary' : 'secondary'} onClick={() => patch({ floors: 1 })}>1 tầng</Button>
              <Button type="button" variant={spec.floors === 2 ? 'primary' : 'secondary'} onClick={() => patch({ floors: 2 })}>2 tầng (Ban công)</Button>
            </div>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="gen-hall-desc" className="block text-sm font-medium text-ink">Mô tả ngắn</label>
            <textarea
              id="gen-hall-desc"
              rows={2}
              className={areaCls}
              placeholder="Ghi chú đặc điểm âm thanh, ánh sáng, quy chuẩn..."
              value={spec.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </div>
        </div>

        <fieldset className="rounded-control border border-line bg-surface-2 p-3">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-ink-2">Quy mô chỗ ngồi khởi tạo</legend>
          <div className="mt-1 grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <label htmlFor="gen-seat-count" className="block text-xs font-medium text-ink-2">Tổng số ghế (1–1.500)</label>
              <input
                id="gen-seat-count"
                type="number"
                min={1}
                max={1500}
                className={fieldCls}
                value={spec.seatCount}
                onChange={(e) => numPatch('seatCount', e.target.value, 1, 1500)}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="gen-seats-per-row" className="block text-xs font-medium text-ink-2">Số ghế mỗi hàng</label>
              <input
                id="gen-seats-per-row"
                type="number"
                min={4}
                max={30}
                className={fieldCls}
                value={spec.seatsPerRow}
                onChange={(e) => numPatch('seatsPerRow', e.target.value, 4, 30)}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="gen-aisles" className="block text-xs font-medium text-ink-2">Lối đi giữa các dãy</label>
              <select
                id="gen-aisles"
                className={fieldCls}
                value={spec.aisles}
                onChange={(e) => patch({ aisles: Number(e.target.value) as 0 | 1 | 2 })}
              >
                <option value={0}>Liền khối (0 lối đi)</option>
                <option value={1}>1 lối đi giữa (2 dãy)</option>
                <option value={2}>2 lối đi (3 dãy)</option>
              </select>
            </div>
          </div>
        </fieldset>

        <fieldset className="rounded-control border border-line bg-surface-2 p-3">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-ink-2">Số lượng thiết bị bố trí ban đầu</legend>
          <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {equipmentFields.map(({ key, label }) => (
              <div key={key} className="space-y-1">
                <label htmlFor={`gen-${key}`} className="block text-xs font-medium text-ink-2">{label}</label>
                <input
                  id={`gen-${key}`}
                  type="number"
                  min={0}
                  max={20}
                  className={fieldCls}
                  value={spec[key] as number}
                  onChange={(e) => numPatch(key, e.target.value, 0, 20)}
                />
              </div>
            ))}
          </div>
        </fieldset>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="layout-grid">Tạo sơ đồ rạp chiếu phim</Button>
        </div>
      </form>
    </Dialog>
  );
}
