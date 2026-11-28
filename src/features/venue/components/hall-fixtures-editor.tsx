'use client';

import { useId } from 'react';
import { Badge, Button, IconButton } from '@/components/ui';
import type { FixturePosition, FixtureType, HallFixture, HallFloor, HallLayoutConfig } from '../contract';
import {
  DEFAULT_SINGLE_FLOOR, DEFAULT_TWO_FLOORS, FIXTURE_POSITION_VALUES, FIXTURE_POSITIONS, FIXTURE_TYPE_VALUES, FIXTURE_TYPES,
  normalizeHallLayoutConfig,
} from '../domain/halls';

const fieldClass =
  'h-9 w-full rounded-control border border-control-border bg-surface px-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none';

const DEFAULT_FIXTURE_POSITIONS: Readonly<Record<FixtureType, FixturePosition>> = {
  backdrop: 'stage_center',
  led: 'stage_center',
  side_screen: 'stage_left',
  speaker: 'stage_left',
  standee: 'wall_left',
  podium: 'stage_right',
  other: 'hall_back',
};

const DEFAULT_FIXTURE_LABELS: Readonly<Record<FixtureType, string>> = {
  backdrop: 'Backdrop sân khấu',
  led: 'Màn LED chính',
  side_screen: 'Màn phụ hội trường',
  speaker: 'Loa hội trường',
  standee: 'Standee chào mừng',
  podium: 'Bục phát biểu',
  other: 'Thiết bị hội trường',
};

function makeFixtureId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `fx-${crypto.randomUUID().slice(0, 8)}`
    : `fx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function HallFixturesEditor({
  value,
  onChange,
  onFloorCountChange,
}: {
  value: HallLayoutConfig | undefined;
  onChange: (next: HallLayoutConfig) => void;
  onFloorCountChange?: (maxFloor: number) => void;
}) {
  const uid = useId();
  const config = normalizeHallLayoutConfig(value);
  const twoFloors = config.floors.length >= 2;
  const maxFloor = twoFloors ? 2 : 1;

  const setFloorMode = (nextTwoFloors: boolean) => {
    const baseFloors: HallFloor[] = nextTwoFloors
      ? [
          { ...(config.floors[0] ?? DEFAULT_TWO_FLOORS[0]!) },
          { ...(config.floors[1] ?? DEFAULT_TWO_FLOORS[1]!) },
        ]
      : [{ ...(config.floors[0] ?? DEFAULT_SINGLE_FLOOR[0]!) }];
    const nextMax = nextTwoFloors ? 2 : 1;
    const fixtures = config.fixtures.map((f) => ({
      ...f,
      floor: Math.min(f.floor, nextMax),
      position: !nextTwoFloors && f.position === 'balcony_front' ? 'hall_back' : f.position,
    }));
    onChange({ floors: baseFloors, fixtures });
    onFloorCountChange?.(nextMax);
  };

  const updateFloorName = (level: number, name: string) => {
    onChange({
      ...config,
      floors: config.floors.map((f) => (f.level === level ? { ...f, name } : f)),
    });
  };

  const addFixture = (type: FixtureType) => {
    const next: HallFixture = {
      id: makeFixtureId(),
      type,
      label: DEFAULT_FIXTURE_LABELS[type],
      position: DEFAULT_FIXTURE_POSITIONS[type],
      floor: 1,
      note: '',
    };
    onChange({ ...config, fixtures: [...config.fixtures, next] });
  };

  const updateFixture = (id: string, patch: Partial<HallFixture>) => {
    onChange({
      ...config,
      fixtures: config.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    });
  };

  const removeFixture = (id: string) => {
    onChange({
      ...config,
      fixtures: config.fixtures.filter((f) => f.id !== id),
    });
  };

  const positionOptions = FIXTURE_POSITION_VALUES.filter((p) => twoFloors || p !== 'balcony_front');

  const at = (position: FixturePosition) => config.fixtures.filter((f) => f.position === position);

  return (
    <div className="space-y-4">
      <div className="rounded-control border border-line bg-surface-2 p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-ink">Cấu trúc số tầng hội trường</p>
            <p className="text-xs text-ink-muted">Hội trường có thể dùng 1 sàn chính hoặc phân chia 2 tầng (ví dụ: Tầng 1 + Tầng 2 Ban công).</p>
          </div>
          <div className="flex items-center gap-1.5" role="group" aria-label="Chọn số tầng">
            <Button
              type="button"
              variant={!twoFloors ? 'primary' : 'secondary'}
              onClick={() => setFloorMode(false)}
            >
              1 tầng
            </Button>
            <Button
              type="button"
              variant={twoFloors ? 'primary' : 'secondary'}
              onClick={() => setFloorMode(true)}
            >
              2 tầng
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {config.floors.map((floor) => {
            const inputId = `${uid}-floor-${floor.level}`;
            return (
              <div key={floor.level} className="space-y-1">
                <label htmlFor={inputId} className="block text-xs font-medium text-ink-2">
                  Tên Tầng {floor.level}
                </label>
                <input
                  id={inputId}
                  type="text"
                  value={floor.name}
                  maxLength={80}
                  onChange={(e) => updateFloorName(floor.level, e.target.value)}
                  className={fieldClass}
                  placeholder={`Ví dụ: Tầng ${floor.level}`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Interactive mini schematic preview of equipment positions */}
      <div className="rounded-control border border-line bg-surface-2 p-3 space-y-2" aria-label="Xem trước vị trí thiết bị">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Sơ đồ vị trí Backdrop · Màn LED · Màn phụ · Standee</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {(['stage_left', 'stage_center', 'stage_right'] as const).map((pos) => (
            <div key={pos} className="rounded-control border border-dashed border-line bg-surface p-2 space-y-1">
              <p className="text-xs font-medium text-ink-muted">{FIXTURE_POSITIONS[pos].short}</p>
              <div className="flex flex-wrap gap-1">
                {at(pos).length > 0
                  ? at(pos).map((f) => <Badge key={f.id} tone={FIXTURE_TYPES[f.type].tone} icon={FIXTURE_TYPES[f.type].icon}>{f.label}</Badge>)
                  : <span className="text-xs text-ink-muted">—</span>}
              </div>
            </div>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {(['wall_left', 'wall_right'] as const).map((pos) => (
            <div key={pos} className="rounded-control border border-dashed border-line bg-surface p-2 space-y-1">
              <p className="text-xs font-medium text-ink-muted">{FIXTURE_POSITIONS[pos].label}</p>
              <div className="flex flex-wrap gap-1">
                {at(pos).length > 0
                  ? at(pos).map((f) => <Badge key={f.id} tone={FIXTURE_TYPES[f.type].tone} icon={FIXTURE_TYPES[f.type].icon}>{f.label}</Badge>)
                  : <span className="text-xs text-ink-muted">—</span>}
              </div>
            </div>
          ))}
        </div>
        <div className={twoFloors ? 'grid gap-2 sm:grid-cols-3' : 'grid gap-2 sm:grid-cols-2'}>
          {(twoFloors ? (['balcony_front', 'hall_back', 'foyer'] as const) : (['hall_back', 'foyer'] as const)).map((pos) => (
            <div key={pos} className="rounded-control border border-dashed border-line bg-surface p-2 space-y-1">
              <p className="text-xs font-medium text-ink-muted">{FIXTURE_POSITIONS[pos].label}</p>
              <div className="flex flex-wrap gap-1">
                {at(pos).length > 0
                  ? at(pos).map((f) => <Badge key={f.id} tone={FIXTURE_TYPES[f.type].tone} icon={FIXTURE_TYPES[f.type].icon}>{f.label}</Badge>)
                  : <span className="text-xs text-ink-muted">—</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Toolbar to add new Backdrop / LED / Side screen / Standee */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm font-semibold text-ink">Danh sách thiết bị ({config.fixtures.length})</span>
        {FIXTURE_TYPE_VALUES.map((type) => (
          <Button key={type} type="button" variant="secondary" icon="plus" onClick={() => addFixture(type)}>
            {FIXTURE_TYPES[type].short}
          </Button>
        ))}
      </div>

      {config.fixtures.length === 0 ? (
        <p className="rounded-control border border-dashed border-line p-3 text-center text-xs text-ink-muted">
          Chưa có Backdrop, Màn LED, Màn phụ hoặc Standee nào. Bấm các nút ở trên để thêm vị trí bố trí.
        </p>
      ) : (
        <ul className="space-y-2">
          {config.fixtures.map((f, idx) => (
            <li key={f.id} className="rounded-control border border-line bg-surface p-2.5">
              <div className="grid gap-2 sm:grid-cols-12 items-end">
                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor={`${uid}-type-${idx}`} className="block text-xs font-medium text-ink-muted">Loại</label>
                  <select
                    id={`${uid}-type-${idx}`}
                    value={f.type}
                    onChange={(e) => updateFixture(f.id, { type: e.target.value as FixtureType })}
                    className={fieldClass}
                  >
                    {FIXTURE_TYPE_VALUES.map((t) => (
                      <option key={t} value={t}>{FIXTURE_TYPES[t].label}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <label htmlFor={`${uid}-label-${idx}`} className="block text-xs font-medium text-ink-muted">Tên / Mô tả thiết bị</label>
                  <input
                    id={`${uid}-label-${idx}`}
                    type="text"
                    value={f.label}
                    maxLength={120}
                    onChange={(e) => updateFixture(f.id, { label: e.target.value })}
                    className={fieldClass}
                    placeholder="Ví dụ: Màn LED chính"
                  />
                </div>
                <div className={maxFloor > 1 ? 'sm:col-span-3 space-y-1' : 'sm:col-span-4 space-y-1'}>
                  <label htmlFor={`${uid}-pos-${idx}`} className="block text-xs font-medium text-ink-muted">Vị trí đặt</label>
                  <select
                    id={`${uid}-pos-${idx}`}
                    value={positionOptions.includes(f.position) ? f.position : 'hall_back'}
                    onChange={(e) => {
                      const pos = e.target.value as FixturePosition;
                      updateFixture(f.id, { position: pos, floor: pos === 'balcony_front' && twoFloors ? 2 : f.floor });
                    }}
                    className={fieldClass}
                  >
                    {positionOptions.map((p) => (
                      <option key={p} value={p}>{FIXTURE_POSITIONS[p].label}</option>
                    ))}
                  </select>
                </div>
                {maxFloor > 1 && (
                  <div className="sm:col-span-2 space-y-1">
                    <label htmlFor={`${uid}-fl-${idx}`} className="block text-xs font-medium text-ink-muted">Tầng</label>
                    <select
                      id={`${uid}-fl-${idx}`}
                      value={f.floor}
                      onChange={(e) => updateFixture(f.id, { floor: Number(e.target.value) })}
                      className={fieldClass}
                    >
                      {config.floors.map((fl) => (
                        <option key={fl.level} value={fl.level}>Tầng {fl.level}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="sm:col-span-1 flex justify-end">
                  <IconButton icon="trash" tone="red" label={`Xóa thiết bị ${f.label || idx + 1}`} onClick={() => removeFixture(f.id)} />
                </div>
                <div className="sm:col-span-12 space-y-1">
                  <label htmlFor={`${uid}-note-${idx}`} className="sr-only">Ghi chú kích thước / vị trí</label>
                  <input
                    id={`${uid}-note-${idx}`}
                    type="text"
                    value={f.note ?? ''}
                    maxLength={160}
                    onChange={(e) => updateFixture(f.id, { note: e.target.value })}
                    className={fieldClass}
                    placeholder="Ghi chú kích thước hoặc số lượng (tùy chọn, vd: 4x3m, 2 chiếc)..."
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
