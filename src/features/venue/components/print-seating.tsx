'use client';

import { PrintPage } from '@/components/ui';
import { formatVNDate } from '@/core/dates';
import { FIXTURE_POSITIONS, FIXTURE_TYPES, formatCount, hallCapacity, normalizeHallLayoutConfig, seatCodes, seatLayoutRows } from '../domain/halls';
import type { SeatingScreenData } from './screen-types';
import { hallTitle } from './seating-view';

const cell = 'border border-paper-ink px-1 py-0.5 align-top';

/** A4 landscape seating chart with the event and hall header, not a print of the app (m4b BUG-27). */
export function PrintSeating({ data }: { data: SeatingScreenData }) {
  const { event, hall, templates, seats, guests, today } = data;
  const names = new Map(guests.ready ? guests.value.map((g) => [g.id, g.name]) : []);
  const occupant = new Map(seats.map((s) => [s.seatCode, s.guestId]));
  const cfg = hall ? normalizeHallLayoutConfig(hall.layoutConfig, hall.zones) : null;
  const multiFloor = (cfg?.floors.length ?? 1) > 1;

  return (
    <PrintPage size="A4" orientation="landscape" margins="nd30">
      <h1 className="text-center text-print-lg font-bold uppercase">Sơ đồ chỗ ngồi hội trường</h1>
      <p className="text-center font-bold">{event.name}</p>
      {hall && cfg ? (
        <>
          <p className="mb-3 text-center text-print-sm italic">
            {hallTitle(hall, templates).name} • Tổng {formatCount(hallCapacity(hall.zones))} ghế ({hall.zones.length} khu{multiFloor ? ` · ${cfg.floors.length} tầng` : ''}) • Ngày tổ chức {formatVNDate(event.eventDate)} • In ngày {formatVNDate(today)}
          </p>
          <p className="mb-2 border border-paper-ink py-1 text-center text-print-sm font-bold">Sân khấu chính</p>
          {cfg.fixtures.length > 0 && (
            <p className="mb-2 text-print-xs">
              <strong>Bố trí thiết bị:</strong>{' '}
              {cfg.fixtures
                .map((f) => `${FIXTURE_TYPES[f.type].label}: ${f.label} (${FIXTURE_POSITIONS[f.position].short}${multiFloor ? `, Tầng ${f.floor}` : ''}${f.note ? ` - ${f.note}` : ''})`)
                .join(' · ')}
            </p>
          )}
          {cfg.floors.map((floor) => {
            const floorZones = hall.zones.filter((z) => (z.floor ?? 1) === floor.level);
            if (floorZones.length === 0) return null;
            return (
              <div key={floor.level} className="mb-4">
                {multiFloor && (
                  <p className="mb-1 border-b border-paper-ink text-print-sm font-bold uppercase">{floor.name}</p>
                )}
                {floorZones.map((zone) => (
                  <section key={zone.key} className="mb-3 break-inside-avoid-page">
                    <h2 className="font-bold">{zone.name}{zone.vipZone ? ' (khu VIP)' : ''}</h2>
                    <table className="mt-1 w-full table-fixed border-collapse text-print-xs">
                      <tbody>
                        {seatLayoutRows(zone).map((row, rowIndex) => (
                          <tr key={rowIndex} className="break-inside-avoid">
                            {row.map((position, columnIndex) => {
                              if (!position) return <td key={`empty-${rowIndex}-${columnIndex}`} className={cell} />;
                              const code = seatCodes(zone)[position.seat - 1]!;
                              const guestId = occupant.get(code);
                              return (
                                <td key={code} className={cell}>
                                  <span className="font-bold">{code}</span>
                                  <br />
                                  {guestId ? names.get(guestId) ?? 'Đã xếp' : 'Trống'}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                ))}
              </div>
            );
          })}
          {!guests.ready && <p className="text-print-xs italic">Danh sách khách mời chưa sẵn sàng: bản in chỉ có mã ghế đã xếp.</p>}
        </>
      ) : (
        <p className="mt-4 text-center">Sự kiện chưa chọn hội trường.</p>
      )}
    </PrintPage>
  );
}
