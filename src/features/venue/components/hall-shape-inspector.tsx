'use client';

import { Badge, Button, IconButton } from '@/components/ui';
import type { HallFloor, HallShape, ShapeTone } from '../contract';
import { SHAPE_KINDS, SHAPE_TONE_VALUES, SHAPE_TONES } from '../domain/halls';

const inputCls =
  'h-8 w-full rounded-control border border-control-border bg-surface px-2 text-xs text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none';

export function HallShapeInspector({
  shape,
  floors,
  cinemaWidth,
  cinemaHeight,
  onUpdate,
  onDuplicate,
  onRemove,
}: {
  shape: HallShape;
  floors: ReadonlyArray<HallFloor>;
  cinemaWidth: number;
  cinemaHeight: number;
  onUpdate: (patch: Partial<HallShape>) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const meta = SHAPE_KINDS[shape.kind];
  const rot = Math.round(shape.rotation ?? 0);
  const w = Math.round(shape.width);
  const h = Math.round(shape.height);
  const px = Math.round(shape.x);
  const py = Math.round(shape.y);
  const fontSize = Math.round(shape.fontSize ?? (shape.kind === 'text' ? 14 : 12));
  const twoFloors = floors.length >= 2;
  const activeTone: ShapeTone = shape.tone ?? 'slate';

  return (
    <div className="space-y-2.5 rounded-control border border-line bg-surface-2 p-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <Badge tone="blue" icon={meta.icon}>{meta.label}</Badge>
        <div className="flex items-center gap-1">
          <IconButton icon="copy" label="Nhân bản khối nền" onClick={onDuplicate} />
          <IconButton icon="trash" tone="red" label="Xóa khối nền" onClick={onRemove} />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="col-span-2 space-y-1">
          <label htmlFor="studio-shape-text" className="block font-medium text-ink-2">Nội dung chữ</label>
          <input
            id="studio-shape-text"
            type="text"
            className={inputCls}
            placeholder="Nhập nhãn hoặc để trống..."
            value={shape.text ?? ''}
            onChange={(e) => onUpdate({ text: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="studio-shape-fontsize" className="block font-medium text-ink-2">Cỡ chữ</label>
          <input
            id="studio-shape-fontsize"
            type="number"
            min={8}
            max={48}
            className={inputCls}
            value={fontSize}
            onChange={(e) => onUpdate({ fontSize: Math.max(8, Math.min(48, Math.trunc(Number(e.target.value) || 12))) })}
          />
        </div>
      </div>

      <div className="space-y-1">
        <span className="block font-medium text-ink-2">Màu nền &amp; viền</span>
        <div className="flex flex-wrap gap-1">
          {SHAPE_TONE_VALUES.map((t) => {
            const info = SHAPE_TONES[t];
            const selected = activeTone === t;
            return (
              <Button
                key={t}
                type="button"
                variant={selected ? 'primary' : 'secondary'}
                onClick={() => onUpdate({ tone: t })}
              >
                {info.label}
              </Button>
            );
          })}
        </div>
        <label className="mt-1 flex cursor-pointer items-center gap-2 pt-1 text-ink-2">
          <input
            type="checkbox"
            checked={Boolean(shape.dashed)}
            onChange={(e) => onUpdate({ dashed: e.target.checked })}
          />
          <span>Viền nét đứt</span>
        </label>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-ink-2">Kích thước ({w} × {h}px)</span>
          {shape.kind === 'circle' && w !== h && (
            <Button type="button" variant="ghost" onClick={() => onUpdate({ height: w })}>Tròn đều</Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-ink-muted">
            <span>Rộng ({w})</span>
            <input
              type="range"
              min={24}
              max={1100}
              value={w}
              aria-label="Chiều rộng khối nền"
              className="w-full"
              onChange={(e) => onUpdate({ width: Number(e.target.value) })}
            />
          </label>
          <label className="space-y-1 text-ink-muted">
            <span>Cao ({h})</span>
            <input
              type="range"
              min={24}
              max={800}
              value={h}
              aria-label="Chiều cao khối nền"
              className="w-full"
              onChange={(e) => onUpdate({ height: Number(e.target.value) })}
            />
          </label>
        </div>
      </div>

      <div className="space-y-1">
        <span className="block font-medium text-ink-2">Xoay khối ({rot}°)</span>
        <div className="flex flex-wrap gap-1">
          {([-90, -45, 0, 45, 90] as const).map((deg) => (
            <Button key={deg} type="button" variant={rot === deg ? 'primary' : 'secondary'} onClick={() => onUpdate({ rotation: deg })}>
              {deg > 0 ? `+${deg}°` : `${deg}°`}
            </Button>
          ))}
        </div>
        <input
          type="range"
          min={-180}
          max={180}
          value={rot}
          aria-label="Góc xoay khối nền"
          className="w-full"
          onChange={(e) => onUpdate({ rotation: Number(e.target.value) })}
        />
      </div>

      <div className="space-y-1">
        <span className="block font-medium text-ink-2">Di chuyển tinh chỉnh</span>
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" variant="secondary" onClick={() => onUpdate({ x: Math.max(24, px - 12) })}>
            <span className="sr-only">Dịch khối nền sang trái</span><span aria-hidden="true">←</span>
          </Button>
          <Button type="button" variant="secondary" onClick={() => onUpdate({ y: Math.max(20, py - 12) })}>
            <span className="sr-only">Dịch khối nền lên trên</span><span aria-hidden="true">↑</span>
          </Button>
          <Button type="button" variant="secondary" onClick={() => onUpdate({ y: Math.min(cinemaHeight - 20, py + 12) })}>
            <span className="sr-only">Dịch khối nền xuống dưới</span><span aria-hidden="true">↓</span>
          </Button>
          <Button type="button" variant="secondary" onClick={() => onUpdate({ x: Math.min(cinemaWidth - 24, px + 12) })}>
            <span className="sr-only">Dịch khối nền sang phải</span><span aria-hidden="true">→</span>
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <label className="flex items-center gap-1 text-ink-muted">
            <span>X</span>
            <input
              type="number"
              aria-label="Tọa độ X khối nền"
              className={inputCls}
              value={px}
              onChange={(e) => onUpdate({ x: Math.max(24, Math.min(cinemaWidth - 24, Math.trunc(Number(e.target.value) || 0))) })}
            />
          </label>
          <label className="flex items-center gap-1 text-ink-muted">
            <span>Y</span>
            <input
              type="number"
              aria-label="Tọa độ Y khối nền"
              className={inputCls}
              value={py}
              onChange={(e) => onUpdate({ y: Math.max(20, Math.min(cinemaHeight - 20, Math.trunc(Number(e.target.value) || 0))) })}
            />
          </label>
        </div>
      </div>

      {twoFloors && (
        <div className="space-y-1">
          <label htmlFor="studio-shape-floor" className="block font-medium text-ink-2">Tầng</label>
          <select
            id="studio-shape-floor"
            className={inputCls}
            value={shape.floor}
            onChange={(e) => onUpdate({ floor: Number(e.target.value) })}
          >
            {floors.map((fl) => <option key={fl.level} value={fl.level}>{fl.name}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}
