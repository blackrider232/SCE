'use client';

import { useState } from 'react';
import { Badge, Button, Icon, IconButton, SectionCard } from '@/components/ui';
import type { SeatCode } from '@/core/brand';
import type { FixtureType, HallFixture, HallLayoutConfig, HallShape, HallShapeKind } from '../contract';
import { fixtureCoords, type ComputedSeat } from '../domain/cinema-geometry';
import { FIXTURE_TYPE_VALUES, FIXTURE_TYPES, formatCount, SHAPE_KIND_VALUES, SHAPE_KINDS } from '../domain/halls';
import type { HallTemplateDraft } from '../domain/schemas';
import { HallShapeInspector } from './hall-shape-inspector';

const inputCls =
  'h-8 w-full rounded-control border border-control-border bg-surface px-2 text-xs text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none';
const areaCls =
  'w-full rounded-control border border-control-border bg-surface px-2 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none';

export function HallStudioPanel({
  draft,
  layoutConfig,
  cinemaWidth,
  cinemaHeight,
  renderedSeats,
  designTool,
  selectedFixtureId,
  selectedShapeId,
  selectedSeatCodes,
  onChangeTool,
  onUpdateMeta,
  onToggleFloors,
  onAddSingleSeat,
  onAddRow,
  onAddFixture,
  onAddShape,
  onSelectFixture,
  onUpdateFixture,
  onDuplicateFixture,
  onRemoveFixture,
  onSelectShape,
  onUpdateShape,
  onDuplicateShape,
  onRemoveShape,
  onMoveSelectedSeats,
  onAlignSelectedSeats,
  onRemoveSelectedSeats,
  onClearSeatSelection,
}: {
  draft: HallTemplateDraft;
  layoutConfig: HallLayoutConfig;
  cinemaWidth: number;
  cinemaHeight: number;
  renderedSeats: ReadonlyArray<ComputedSeat>;
  designTool: 'select' | 'add_seat';
  selectedFixtureId: string | null;
  selectedShapeId: string | null;
  selectedSeatCodes: ReadonlySet<SeatCode>;
  onChangeTool: (tool: 'select' | 'add_seat') => void;
  onUpdateMeta: (patch: Partial<Pick<HallTemplateDraft, 'name' | 'location' | 'description'>>) => void;
  onToggleFloors: (twoFloors: boolean) => void;
  onAddSingleSeat: (floor: number) => void;
  onAddRow: (count: number, floor: number) => void;
  onAddFixture: (type: FixtureType) => void;
  onAddShape: (kind: HallShapeKind) => void;
  onSelectFixture: (id: string | null) => void;
  onUpdateFixture: (id: string, patch: Partial<HallFixture>) => void;
  onDuplicateFixture: (id: string) => void;
  onRemoveFixture: (id: string) => void;
  onSelectShape: (id: string | null) => void;
  onUpdateShape: (id: string, patch: Partial<HallShape>) => void;
  onDuplicateShape: (id: string) => void;
  onRemoveShape: (id: string) => void;
  onMoveSelectedSeats: (dx: number, dy: number) => void;
  onAlignSelectedSeats: (mode: 'align-y' | 'distribute-x') => void;
  onRemoveSelectedSeats: () => void;
  onClearSeatSelection: () => void;
}) {
  const [newRowSeats, setNewRowSeats] = useState(10);
  const [newRowFloor, setNewRowFloor] = useState(1);

  const twoFloors = layoutConfig.floors.length >= 2;
  const activeNewFloor = twoFloors ? newRowFloor : 1;
  const selectedFixture = selectedFixtureId
    ? layoutConfig.fixtures.find((f) => f.id === selectedFixtureId) ?? null
    : null;
  const shapes = layoutConfig.shapes ?? [];
  const selectedShape = selectedShapeId
    ? shapes.find((s) => s.id === selectedShapeId) ?? null
    : null;
  const selectedSeatPreview = renderedSeats
    .filter((s) => selectedSeatCodes.has(s.code))
    .slice(0, 6)
    .map((s) => s.code);

  return (
    <SectionCard
      title="Công cụ thiết kế hội trường"
      icon="pencil"
      subtitle="Bấm trực tiếp ghế hoặc thiết bị trên sơ đồ để di chuyển, xoay góc, đổi tên."
    >
      <div className="space-y-4">
        {/* 1. Thông tin cơ bản & Tầng */}
        <div className="space-y-2 border-b border-line pb-3">
          <p className="text-xs font-semibold text-ink">1. Thông tin &amp; số tầng</p>
          <div className="space-y-1">
            <label htmlFor="studio-hall-name" className="block text-xs font-medium text-ink-2">
              Tên hội trường <span className="text-danger-ink">*</span>
            </label>
            <input
              id="studio-hall-name"
              type="text"
              className={inputCls}
              value={draft.name}
              onChange={(e) => onUpdateMeta({ name: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="studio-hall-location" className="block text-xs font-medium text-ink-2">Địa chỉ / vị trí</label>
            <input
              id="studio-hall-location"
              type="text"
              className={inputCls}
              value={draft.location}
              onChange={(e) => onUpdateMeta({ location: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="studio-hall-desc" className="block text-xs font-medium text-ink-2">Mô tả ngắn</label>
            <textarea
              id="studio-hall-desc"
              rows={2}
              className={areaCls}
              value={draft.description}
              onChange={(e) => onUpdateMeta({ description: e.target.value })}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-xs font-medium text-ink-2">Cấu trúc tầng:</span>
            <div className="flex gap-1">
              <Button type="button" variant={!twoFloors ? 'primary' : 'secondary'} onClick={() => onToggleFloors(false)}>1 tầng</Button>
              <Button type="button" variant={twoFloors ? 'primary' : 'secondary'} onClick={() => onToggleFloors(true)}>2 tầng</Button>
            </div>
          </div>
        </div>

        {/* 2. Thêm ghế & thiết bị */}
        <div className="space-y-2.5 border-b border-line pb-3">
          <p className="text-xs font-semibold text-ink">2. Thêm ghế &amp; thiết bị</p>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" variant="secondary" icon="plus" onClick={() => onAddSingleSeat(activeNewFloor)}>
              Thêm 1 ghế
            </Button>
            <Button
              type="button"
              variant={designTool === 'add_seat' ? 'primary' : 'secondary'}
              icon="armchair"
              onClick={() => onChangeTool(designTool === 'add_seat' ? 'select' : 'add_seat')}
            >
              {designTool === 'add_seat' ? 'Đang bật: Click đặt ghế' : 'Click đặt ghế'}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 rounded-control border border-line bg-surface-2 p-2 text-xs">
            <label htmlFor="studio-row-seats" className="font-medium text-ink-2">Hàng mới:</label>
            <input
              id="studio-row-seats"
              type="number"
              min={1}
              max={30}
              className="h-8 w-14 rounded-control border border-control-border bg-surface px-1.5 text-center text-xs tabular-nums text-ink focus:border-focus focus:outline-none"
              value={newRowSeats}
              onChange={(e) => setNewRowSeats(Math.max(1, Math.min(30, Math.trunc(Number(e.target.value) || 1))))}
            />
            {twoFloors && (
              <select
                aria-label="Chọn tầng thêm ghế"
                className="h-8 rounded-control border border-control-border bg-surface px-1.5 text-xs text-ink focus:border-focus focus:outline-none"
                value={newRowFloor}
                onChange={(e) => setNewRowFloor(Number(e.target.value))}
              >
                {layoutConfig.floors.map((f) => <option key={f.level} value={f.level}>T{f.level}</option>)}
              </select>
            )}
            <Button type="button" variant="secondary" icon="plus" onClick={() => onAddRow(newRowSeats, activeNewFloor)}>
              Thêm 1 hàng
            </Button>
          </div>

          <div className="space-y-1">
            <span className="block text-xs font-medium text-ink-2">Thêm thiết bị:</span>
            <div className="flex flex-wrap gap-1.5">
              {FIXTURE_TYPE_VALUES.map((type) => (
                <Button key={type} type="button" variant="secondary" icon={FIXTURE_TYPES[type].icon} onClick={() => onAddFixture(type)}>
                  {FIXTURE_TYPES[type].short}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-xs font-medium text-ink-2">Vẽ khối nền (Background):</span>
            <div className="flex flex-wrap gap-1.5">
              {SHAPE_KIND_VALUES.map((kind) => (
                <Button key={kind} type="button" variant="secondary" icon={SHAPE_KINDS[kind].icon} onClick={() => onAddShape(kind)}>
                  {SHAPE_KINDS[kind].short}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {/* 3. Thuộc tính đối tượng đang chọn */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-ink">3. Chỉnh đối tượng đang chọn</p>

          {selectedFixture ? (() => {
            const fc = fixtureCoords(selectedFixture, { width: cinemaWidth, height: cinemaHeight });
            const rot = selectedFixture.rotation ?? fc.rotation;
            const wid = selectedFixture.width ?? fc.width;
            const px = Math.round(selectedFixture.x ?? fc.x);
            const py = Math.round(selectedFixture.y ?? fc.y);
            return (
              <div className="space-y-2.5 rounded-control border border-line bg-surface-2 p-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={FIXTURE_TYPES[selectedFixture.type].tone} icon={FIXTURE_TYPES[selectedFixture.type].icon}>
                    {FIXTURE_TYPES[selectedFixture.type].label}
                  </Badge>
                  <div className="flex items-center gap-1">
                    <IconButton icon="copy" label="Nhân bản thiết bị" onClick={() => onDuplicateFixture(selectedFixture.id)} />
                    <IconButton icon="trash" tone="red" label="Xóa thiết bị" onClick={() => onRemoveFixture(selectedFixture.id)} />
                  </div>
                </div>
                <div className="space-y-1">
                  <label htmlFor="studio-fx-label" className="block font-medium text-ink-2">Tên thiết bị</label>
                  <input
                    id="studio-fx-label"
                    type="text"
                    className={inputCls}
                    value={selectedFixture.label}
                    onChange={(e) => onUpdateFixture(selectedFixture.id, { label: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label htmlFor="studio-fx-type" className="block font-medium text-ink-2">Loại thiết bị</label>
                    <select
                      id="studio-fx-type"
                      className={inputCls}
                      value={selectedFixture.type}
                      onChange={(e) => onUpdateFixture(selectedFixture.id, { type: e.target.value as FixtureType })}
                    >
                      {FIXTURE_TYPE_VALUES.map((t) => <option key={t} value={t}>{FIXTURE_TYPES[t].label}</option>)}
                    </select>
                  </div>
                  {twoFloors && (
                    <div className="space-y-1">
                      <label htmlFor="studio-fx-floor" className="block font-medium text-ink-2">Tầng</label>
                      <select
                        id="studio-fx-floor"
                        className={inputCls}
                        value={selectedFixture.floor}
                        onChange={(e) => onUpdateFixture(selectedFixture.id, { floor: Number(e.target.value) })}
                      >
                        {layoutConfig.floors.map((fl) => <option key={fl.level} value={fl.level}>Tầng {fl.level}</option>)}
                      </select>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <span className="block font-medium text-ink-2">Xoay thiết bị ({rot}°)</span>
                  <div className="flex flex-wrap gap-1">
                    {([-90, -45, 0, 45, 90] as const).map((deg) => (
                      <Button key={deg} type="button" variant={rot === deg ? 'primary' : 'secondary'} onClick={() => onUpdateFixture(selectedFixture.id, { rotation: deg })}>
                        {deg > 0 ? `+${deg}°` : `${deg}°`}
                      </Button>
                    ))}
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={rot}
                    aria-label="Góc xoay thiết bị"
                    className="w-full"
                    onChange={(e) => onUpdateFixture(selectedFixture.id, { rotation: Number(e.target.value) })}
                  />
                </div>

                <div className="space-y-1">
                  <span className="block font-medium text-ink-2">Kích thước chiều rộng ({wid}px)</span>
                  <input
                    type="range"
                    min={32}
                    max={480}
                    value={wid}
                    aria-label="Kích thước thiết bị"
                    className="w-full"
                    onChange={(e) => onUpdateFixture(selectedFixture.id, { width: Number(e.target.value) })}
                  />
                </div>

                <div className="space-y-1">
                  <span className="block font-medium text-ink-2">Di chuyển tinh chỉnh</span>
                  <div className="flex flex-wrap items-center gap-1">
                    <Button type="button" variant="secondary" onClick={() => onUpdateFixture(selectedFixture.id, { x: Math.max(24, px - 12) })}>
                      <span className="sr-only">Dịch thiết bị sang trái</span><span aria-hidden="true">←</span>
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => onUpdateFixture(selectedFixture.id, { y: Math.max(20, py - 12) })}>
                      <span className="sr-only">Dịch thiết bị lên trên</span><span aria-hidden="true">↑</span>
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => onUpdateFixture(selectedFixture.id, { y: Math.min(cinemaHeight - 20, py + 12) })}>
                      <span className="sr-only">Dịch thiết bị xuống dưới</span><span aria-hidden="true">↓</span>
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => onUpdateFixture(selectedFixture.id, { x: Math.min(cinemaWidth - 24, px + 12) })}>
                      <span className="sr-only">Dịch thiết bị sang phải</span><span aria-hidden="true">→</span>
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <label className="flex items-center gap-1 text-ink-muted">
                      <span>X</span>
                      <input
                        type="number"
                        aria-label="Tọa độ X thiết bị"
                        className={inputCls}
                        value={px}
                        onChange={(e) => onUpdateFixture(selectedFixture.id, { x: Math.max(24, Math.min(cinemaWidth - 24, Math.trunc(Number(e.target.value) || 0))) })}
                      />
                    </label>
                    <label className="flex items-center gap-1 text-ink-muted">
                      <span>Y</span>
                      <input
                        type="number"
                        aria-label="Tọa độ Y thiết bị"
                        className={inputCls}
                        value={py}
                        onChange={(e) => onUpdateFixture(selectedFixture.id, { y: Math.max(20, Math.min(cinemaHeight - 20, Math.trunc(Number(e.target.value) || 0))) })}
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="studio-fx-note" className="block font-medium text-ink-2">Ghi chú</label>
                  <input
                    id="studio-fx-note"
                    type="text"
                    className={inputCls}
                    placeholder="Ghi chú kỹ thuật..."
                    value={selectedFixture.note ?? ''}
                    onChange={(e) => onUpdateFixture(selectedFixture.id, { note: e.target.value })}
                  />
                </div>
              </div>
            );
          })() : selectedShape ? (
            <HallShapeInspector
              shape={selectedShape}
              floors={layoutConfig.floors}
              cinemaWidth={cinemaWidth}
              cinemaHeight={cinemaHeight}
              onUpdate={(patch) => onUpdateShape(selectedShape.id, patch)}
              onDuplicate={() => onDuplicateShape(selectedShape.id)}
              onRemove={() => onRemoveShape(selectedShape.id)}
            />
          ) : selectedSeatCodes.size > 0 ? (
            <div className="space-y-2.5 rounded-control border border-line bg-surface-2 p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">
                  Đang chọn {formatCount(selectedSeatCodes.size)} ghế
                </span>
                <Button type="button" variant="ghost" onClick={onClearSeatSelection}>Bỏ chọn</Button>
              </div>
              <p className="text-ink-muted">
                {selectedSeatPreview.join(', ')}{selectedSeatCodes.size > 6 ? ` ... (+${selectedSeatCodes.size - 6})` : ''}
              </p>
              <div className="space-y-1">
                <span className="block font-medium text-ink-2">Di chuyển ghế đang chọn (kéo thả hoặc mũi tên)</span>
                <div className="flex flex-wrap items-center gap-1">
                  <Button type="button" variant="secondary" onClick={() => onMoveSelectedSeats(-10, 0)}>
                    <span className="sr-only">Dịch ghế sang trái</span><span aria-hidden="true">←</span>
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => onMoveSelectedSeats(0, -10)}>
                    <span className="sr-only">Dịch ghế lên trên</span><span aria-hidden="true">↑</span>
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => onMoveSelectedSeats(0, 10)}>
                    <span className="sr-only">Dịch ghế xuống dưới</span><span aria-hidden="true">↓</span>
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => onMoveSelectedSeats(10, 0)}>
                    <span className="sr-only">Dịch ghế sang phải</span><span aria-hidden="true">→</span>
                  </Button>
                </div>
              </div>
              {selectedSeatCodes.size >= 2 && (
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" variant="secondary" onClick={() => onAlignSelectedSeats('align-y')}>Căn thẳng hàng</Button>
                  <Button type="button" variant="secondary" onClick={() => onAlignSelectedSeats('distribute-x')}>Dàn đều ngang</Button>
                </div>
              )}
              <div className="pt-1">
                <Button type="button" variant="danger" icon="trash" onClick={onRemoveSelectedSeats}>
                  Xóa {selectedSeatCodes.size} ghế đã chọn
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="rounded-control border border-dashed border-line p-2.5 text-xs text-ink-muted">
                Bấm vào ghế, thiết bị hoặc khối nền (hình chữ nhật, hình tròn, text box) để kéo thả, đổi tên, xoay góc hoặc chỉnh kích thước.
              </p>
              {shapes.length > 0 && (
                <div className="space-y-1">
                  <span className="block text-2xs font-semibold uppercase tracking-wide text-ink-muted">Khối nền ({shapes.length})</span>
                  <ul className="space-y-1 text-xs" aria-label="Danh sách khối nền trên sơ đồ">
                    {shapes.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          onClick={() => onSelectShape(s.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-control border border-line bg-surface px-2 py-1.5 text-left hover:bg-surface-2"
                        >
                          <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-ink">
                            <Icon name={SHAPE_KINDS[s.kind].icon} size={13} />
                            <span className="truncate">{s.text || SHAPE_KINDS[s.kind].label}</span>
                          </span>
                          {twoFloors && <span className="shrink-0 text-ink-muted">T{s.floor}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {layoutConfig.fixtures.length > 0 && (
                <div className="space-y-1">
                  <span className="block text-2xs font-semibold uppercase tracking-wide text-ink-muted">Thiết bị ({layoutConfig.fixtures.length})</span>
                  <ul className="space-y-1 text-xs" aria-label="Danh sách thiết bị trên sơ đồ">
                    {layoutConfig.fixtures.map((f) => (
                      <li key={f.id}>
                        <button
                          type="button"
                          onClick={() => onSelectFixture(f.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-control border border-line bg-surface px-2 py-1.5 text-left hover:bg-surface-2"
                        >
                          <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-ink">
                            <Icon name={FIXTURE_TYPES[f.type].icon} size={13} />
                            <span className="truncate">{f.label}</span>
                          </span>
                          {twoFloors && <span className="shrink-0 text-ink-muted">T{f.floor}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </SectionCard>
  );
}
