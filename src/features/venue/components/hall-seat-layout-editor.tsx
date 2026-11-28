'use client';

import { useState } from 'react';
import { Button } from '@/components/ui';
import type { HallZone } from '../contract';
import { MAX_SEATS_PER_ROW, moveSeat, reflowSeatLayout, resizeSeatLayout, seatLayoutRows } from '../domain/halls';

export function HallSeatLayoutEditor({ zone, onLayoutChange, onSeatCountChange }: {
  zone: HallZone;
  onLayoutChange: (layout: NonNullable<HallZone['seatLayout']>) => void;
  onSeatCountChange: (count: number, layout: NonNullable<HallZone['seatLayout']>) => void;
}) {
  const layout = resizeSeatLayout(zone.seatLayout, zone.seatCount);
  const [dragging, setDragging] = useState<number | null>(null);
  const rows = seatLayoutRows({ ...zone, seatLayout: layout }, 1);

  const dropAt = (row: number, column: number) => (event: React.DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const seat = Number(event.dataTransfer.getData('text/seat-number')) || dragging;
    if (seat) onLayoutChange(moveSeat(layout, seat, row, column));
    setDragging(null);
  };

  return (
    <div className="space-y-2" aria-label={`Bố trí ghế ${zone.name}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-xs font-semibold text-ink-2">Số ghế mỗi hàng: {layout.columns}</span>
        <Button variant="secondary" icon="plus" disabled={zone.seatCount >= 500}
          onClick={() => onSeatCountChange(zone.seatCount + 1, resizeSeatLayout(layout, zone.seatCount + 1))}>Thêm ghế</Button>
        <Button variant="secondary" disabled={zone.seatCount <= 1}
          onClick={() => onSeatCountChange(zone.seatCount - 1, resizeSeatLayout(layout, zone.seatCount - 1))}>Bớt ghế cuối</Button>
        <Button variant="secondary" disabled={layout.columns <= 1}
          onClick={() => onLayoutChange(reflowSeatLayout(zone.seatCount, layout.columns - 1))}>Hẹp hơn</Button>
        <Button variant="secondary" icon="plus" disabled={layout.columns >= Math.min(MAX_SEATS_PER_ROW, Math.max(1, zone.seatCount))}
          onClick={() => onLayoutChange(reflowSeatLayout(zone.seatCount, layout.columns + 1))}>Rộng hơn</Button>
      </div>
      <div className="overflow-x-auto rounded-control border border-dashed border-line bg-surface-2 p-2">
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${layout.columns}, minmax(${layout.columns > 12 ? '1.75rem' : '0'}, 1fr))` }}>
          {rows.flatMap((row, rowIndex) => row.map((position, columnIndex) => {
            const key = `${rowIndex + 1}:${columnIndex + 1}`;
            const seat = position?.seat;
            return (
              <button
                key={key}
                type="button"
                draggable={seat !== undefined}
                aria-pressed={seat !== undefined && dragging === seat}
                aria-label={seat === undefined ? `Vị trí trống hàng ${rowIndex + 1}, ghế ${columnIndex + 1}` : `Ghế ${zone.prefix}${String(seat).padStart(2, '0')}, hàng ${rowIndex + 1}`}
                title={seat === undefined ? 'Thả ghế vào vị trí này' : `${zone.prefix}${String(seat).padStart(2, '0')} · kéo để đổi vị trí`}
                onClick={() => {
                  if (dragging === null) {
                    if (seat !== undefined) setDragging(seat);
                  } else if (seat === dragging) {
                    setDragging(null);
                  } else {
                    onLayoutChange(moveSeat(layout, dragging, rowIndex + 1, columnIndex + 1));
                    setDragging(null);
                  }
                }}
                onDragStart={(event) => {
                  if (seat === undefined) return;
                  setDragging(seat);
                  event.dataTransfer.setData('text/seat-number', String(seat));
                  event.dataTransfer.effectAllowed = 'move';
                }}
                onDragEnd={() => setDragging(null)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={dropAt(rowIndex + 1, columnIndex + 1)}
                className={[
                  'flex aspect-square min-w-0 items-center justify-center overflow-hidden rounded-control border text-xs font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                  seat === undefined ? 'border-dashed border-line bg-surface' : 'border-brand/40 bg-surface text-brand hover:bg-surface-3',
                  seat !== undefined && dragging === seat ? 'opacity-40' : '',
                ].join(' ')}
              >
                {seat === undefined ? <span aria-hidden="true" className="text-ink-muted">+</span> : String(seat).padStart(2, '0')}
              </button>
            );
          }))}
        </div>
      </div>
      <p className="text-xs text-ink-muted">Đổi số ghế mỗi hàng sẽ dàn lại theo mã ghế. Sau đó kéo ghế vào ô trống hoặc thả lên ghế khác để đổi chỗ. Trên màn hình cảm ứng, chạm ghế rồi chạm vị trí mới. Mã ghế vẫn giữ nguyên.</p>
    </div>
  );
}
