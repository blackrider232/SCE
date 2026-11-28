'use client';

import { PrintPage } from '@/components/ui';
import { formatVNDate } from '@/core/dates';
import { computeCinemaLayout, fixtureCoords } from '../domain/cinema-geometry';
import { FIXTURE_POSITIONS, FIXTURE_TYPES, formatCount, hallCapacity, normalizeHallLayoutConfig, seatCodes, seatLayoutRows } from '../domain/halls';
import type { SeatingScreenData } from './screen-types';
import { hallTitle } from './seating-view';

const cell = 'border border-paper-ink px-1 py-0.5 align-top';

/** A4 landscape seating chart with visual floorplan + structured zone tables (m4b BUG-27). */
export function PrintSeating({ data }: { data: SeatingScreenData }) {
  const { event, hall, templates, seats, guests, today } = data;
  const names = new Map(guests.ready ? guests.value.map((g) => [g.id, g.name]) : []);
  const occupant = new Map(seats.map((s) => [s.seatCode, s.guestId]));
  const cfg = hall ? normalizeHallLayoutConfig(hall.layoutConfig, hall.zones) : null;
  const multiFloor = (cfg?.floors.length ?? 1) > 1;
  const cinema = hall ? computeCinemaLayout(hall) : null;

  return (
    <PrintPage size="A4" orientation="landscape" margins="nd30">
      <h1 className="text-center text-print-lg font-bold uppercase">Sơ đồ chỗ ngồi hội trường</h1>
      <p className="text-center font-bold">{event.name}</p>
      {hall && cfg && cinema ? (
        <>
          <p className="mb-3 text-center text-print-sm italic">
            {hallTitle(hall, templates).name} • Tổng {formatCount(hallCapacity(hall.zones))} ghế ({hall.zones.length} khu{multiFloor ? ` · ${cfg.floors.length} tầng` : ''}) • Ngày tổ chức {formatVNDate(event.eventDate)} • In ngày {formatVNDate(today)}
          </p>

          {/* Compact Visual Floorplan Summary */}
          <div className="mb-3 break-inside-avoid-page border border-paper-ink p-2">
            <svg viewBox={`0 0 ${cinema.width} ${cinema.height}`} className="mx-auto block w-full max-h-96" aria-hidden="true">
              <rect x="180" y="20" width={cinema.width - 360} height="68" fill="none" stroke="currentColor" strokeWidth="2" />
              <text x={cinema.width / 2} y="60" textAnchor="middle" fontSize="14" fontWeight="700">SÂN KHẤU CHÍNH</text>
              {cfg.fixtures.map((f) => {
                const { x, y, rotation, width } = fixtureCoords(f, cinema);
                return (
                  <g key={f.id} transform={`translate(${x}, ${y}) rotate(${rotation})`}>
                    <rect x={-width / 2} y="-12" width={width} height="24" rx="4" fill="none" stroke="currentColor" strokeDasharray="3 2" />
                    <text x="0" y="4" textAnchor="middle" fontSize="9" fontWeight="700">{f.label}</text>
                  </g>
                );
              })}
              {cinema.seats.map((s) => {
                const isTaken = occupant.has(s.code);
                return (
                  <rect
                    key={s.code}
                    x={s.x}
                    y={s.y}
                    width={s.w}
                    height={s.h}
                    rx="2"
                    fill={isTaken ? 'currentColor' : 'none'}
                    fillOpacity={isTaken ? 0.25 : 0}
                    stroke="currentColor"
                    strokeWidth="0.8"
                  />
                );
              })}
            </svg>
          </div>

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
