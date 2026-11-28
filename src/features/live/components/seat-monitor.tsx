'use client';

// "Giám sát chỗ ngồi" (m5 §1.6, §3.5): every zone of the event's hall with
// its real seats (decision 19, BUG-19) as a compact heat map. Tiles are
// read-only text, never a check-in toggle (BUG-09); the state is a word, not
// only a colour (BUG-37); there is no lounge state (decision 11, BUG-22).

import { Badge, EmptyState, ProgressBar } from '@/components/ui';
import { ZONE_COLORS } from '@/features/venue';
import { formatAt, monitorZones, type MonitorZone, type SeatTile } from '../domain/desk';
import type { LiveScreenData } from '../domain/screen';
import { LiveStatus } from './live-status';

/** 'A-' -> 'A': the prefix carries its own dash, which reads as a typo next to a name. */
const zoneLetter = (prefix: string) => prefix.replace(/-+$/, '') || prefix;

export function SeatMonitor({ data, connected }: { data: LiveScreenData; connected: boolean }) {
  const { hall, seats, roster, now } = data;
  if (!hall) {
    return (
      <div className="rounded-card border border-line bg-surface">
        <EmptyState icon="building" title="Sự kiện chưa chọn hội trường" text="Chọn hội trường và xếp chỗ ở mục Sơ đồ chỗ ngồi (Khách mời) để theo dõi chỗ ngồi tại đây." />
      </div>
    );
  }
  const zones = monitorZones(hall, seats, roster);
  const assigned = zones.reduce((n, z) => n + z.assigned, 0);
  const arrived = zones.reduce((n, z) => n + z.arrived, 0);
  const capacity = zones.reduce((n, z) => n + z.seats, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-2">
          {assigned > 0
            ? <><span className="font-semibold tabular-nums text-ink">{arrived}/{assigned}</span> khách đã xếp ghế đã đến<span className="text-ink-muted"> • {assigned}/{capacity} ghế đã xếp</span></>
            : `Chưa xếp ghế cho khách nào • ${capacity} ghế`}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <ul aria-label="Chú giải" className="flex flex-wrap items-center gap-3 text-xs text-ink-2">
            <li className="flex items-center gap-1.5"><span aria-hidden="true" data-tone="emerald" className="inline-block size-3 rounded-sm border border-(--tone-bd) bg-(--tone-bg)" />Đã đến</li>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" data-tone="amber" className="inline-block size-3 rounded-sm border border-(--tone-bd) bg-(--tone-bg)" />Chờ (đã xếp, chưa đến)</li>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="inline-block size-3 rounded-sm border border-dashed border-control-border" />Trống</li>
          </ul>
          <LiveStatus connected={connected} />
        </div>
      </div>
      <div className="space-y-5 rounded-card border border-line bg-surface p-4">
        <p className="rounded-control bg-surface-3 px-3 py-1.5 text-center text-xs font-semibold text-ink-2">Sân khấu</p>
        {zones.map((z) => <ZoneSection key={z.zone.key} z={z} now={now} />)}
      </div>
    </div>
  );
}

function ZoneSection({ z, now }: { z: MonitorZone; now: LiveScreenData['now'] }) {
  return (
    <section aria-labelledby={`live-zone-${z.zone.key}`} className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge tone={ZONE_COLORS[z.zone.color].tone}>{zoneLetter(z.zone.prefix)}</Badge>
        <h3 id={`live-zone-${z.zone.key}`} className="min-w-0 text-sm font-semibold break-words text-ink">{z.zone.name}</h3>
        {z.zone.vipZone && <Badge tone="amber" icon="star">Khu VIP</Badge>}
        <span className="ml-auto text-sm text-ink-2">
          {z.assigned > 0
            ? <><span className="font-semibold tabular-nums text-ink">{z.arrived}/{z.assigned}</span> đã đến<span className="text-ink-muted"> • {z.assigned}/{z.seats} ghế đã xếp</span></>
            : <span className="text-ink-muted">Chưa xếp khách • {z.seats} ghế</span>}
        </span>
      </div>
      {z.assigned > 0 && <ProgressBar value={z.arrived} max={z.assigned} tone="emerald" label={`${z.zone.name}: đã đến`} compact />}
      <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-6 lg:grid-cols-10 2xl:grid-cols-12">
        {z.tiles.map((t) => <Tile key={t.code} t={t} now={now} />)}
      </ul>
    </section>
  );
}

function Tile({ t, now }: { t: SeatTile; now: LiveScreenData['now'] }) {
  if (t.state === 'empty') {
    return (
      <li className="flex min-h-11 flex-col justify-center rounded-control border border-dashed border-control-border px-2 py-1 text-xs">
        <span className="font-mono font-semibold text-ink-muted">{t.code}</span>
        <span className="text-ink-muted">Trống</span>
      </li>
    );
  }
  const name = t.guest?.name ?? 'Đã xếp';
  const arrived = t.state === 'arrived';
  return (
    <li
      data-tone={arrived ? 'emerald' : 'amber'}
      className="flex min-h-11 min-w-0 flex-col justify-center rounded-control border border-(--tone-bd) bg-(--tone-bg) px-2 py-1 text-xs"
      title={`${t.code}: ${name} (${arrived ? `đã đến ${formatAt(t.at, now)}` : 'chưa đến'})`}
    >
      <span className="flex items-center justify-between gap-1">
        <span className="font-mono font-semibold text-ink">{t.code}</span>
        <span className="text-(--tone-fg)">{arrived ? 'Đã đến' : 'Chờ'}</span>
      </span>
      <span className="truncate font-medium text-ink">{name}</span>
    </li>
  );
}
