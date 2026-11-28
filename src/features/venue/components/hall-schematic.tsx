'use client';

import { Badge } from '@/components/ui';
import type { FixturePosition, HallFixture, HallFloor } from '../contract';
import { FIXTURE_POSITIONS, FIXTURE_TYPE_VALUES, FIXTURE_TYPES } from '../domain/halls';

export function FixtureBadge({ fixture }: { fixture: HallFixture }) {
  const meta = FIXTURE_TYPES[fixture.type];
  const title = `${meta.label}: ${fixture.label} (${FIXTURE_POSITIONS[fixture.position].label}${fixture.note ? ` · ${fixture.note}` : ''})`;
  return (
    <span title={title} className="inline-flex items-center">
      <Badge tone={meta.tone} icon={meta.icon}>
        {fixture.label}
        {fixture.note ? ` (${fixture.note})` : ''}
      </Badge>
    </span>
  );
}

export function fixtureSummary(fixtures: ReadonlyArray<HallFixture>): string {
  if (fixtures.length === 0) return 'Chưa bố trí thiết bị';
  const counts = new Map<string, number>();
  for (const f of fixtures) counts.set(f.type, (counts.get(f.type) ?? 0) + 1);
  return FIXTURE_TYPE_VALUES
    .filter((t) => (counts.get(t) ?? 0) > 0)
    .map((t) => `${counts.get(t)} ${FIXTURE_TYPES[t].short}`)
    .join(' · ');
}

function byPos(fixtures: ReadonlyArray<HallFixture>, position: FixturePosition, floor?: number): HallFixture[] {
  return fixtures.filter((f) => f.position === position && (floor === undefined || f.floor === floor));
}

export function StageHeader({ fixtures }: { fixtures: ReadonlyArray<HallFixture> }) {
  const left = byPos(fixtures, 'stage_left');
  const center = byPos(fixtures, 'stage_center');
  const right = byPos(fixtures, 'stage_right');
  const hasAny = left.length > 0 || center.length > 0 || right.length > 0;

  return (
    <div className="rounded-control border border-line bg-surface-3 p-2.5 text-center space-y-2">
      <div>
        <p className="text-sm font-semibold text-ink">Sân khấu</p>
        <p className="text-xs text-ink-muted">Bục phát biểu · Bàn đoàn chủ tịch · Cabin dịch</p>
      </div>
      {hasAny && (
        <div className="grid gap-2 sm:grid-cols-3 text-left">
          {[
            { title: 'Cánh trái', items: left },
            { title: 'Trung tâm sân khấu', items: center },
            { title: 'Cánh phải', items: right },
          ].map((slot) => (
            <div key={slot.title} className="rounded-control border border-dashed border-line bg-surface px-2 py-1.5">
              <p className="text-xs font-medium text-ink-muted mb-1">{slot.title}</p>
              <div className="flex flex-wrap gap-1">
                {slot.items.length > 0
                  ? slot.items.map((f) => <FixtureBadge key={f.id} fixture={f} />)
                  : <span className="text-xs text-ink-muted">—</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function WallFixtureStrip({ fixtures, floor }: { fixtures: ReadonlyArray<HallFixture>; floor: number }) {
  const left = byPos(fixtures, 'wall_left', floor);
  const right = byPos(fixtures, 'wall_right', floor);
  if (left.length === 0 && right.length === 0) return null;

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="rounded-control border border-dashed border-line bg-surface-2 px-2.5 py-1.5 flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-ink-muted">Tường / Lối vào trái:</span>
        {left.length > 0 ? left.map((f) => <FixtureBadge key={f.id} fixture={f} />) : <span className="text-xs text-ink-muted">—</span>}
      </div>
      <div className="rounded-control border border-dashed border-line bg-surface-2 px-2.5 py-1.5 flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-ink-muted">Tường / Lối vào phải:</span>
        {right.length > 0 ? right.map((f) => <FixtureBadge key={f.id} fixture={f} />) : <span className="text-xs text-ink-muted">—</span>}
      </div>
    </div>
  );
}

export function BalconyRail({ floor, fixtures }: { floor: HallFloor; fixtures: ReadonlyArray<HallFixture> }) {
  const rail = byPos(fixtures, 'balcony_front');
  return (
    <div className="rounded-control border border-line bg-surface-2 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <Badge tone="purple" icon="layers">{floor.name}</Badge>
        <span className="text-xs text-ink-muted">Lan can hướng về sân khấu</span>
      </div>
      {rail.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {rail.map((f) => <FixtureBadge key={f.id} fixture={f} />)}
        </div>
      )}
    </div>
  );
}

export function RearFoyerStrip({ fixtures }: { fixtures: ReadonlyArray<HallFixture> }) {
  const back = byPos(fixtures, 'hall_back');
  const foyer = byPos(fixtures, 'foyer');
  if (back.length === 0 && foyer.length === 0) return null;

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {back.length > 0 && (
        <div className="rounded-control border border-dashed border-line bg-surface-2 px-2.5 py-2 space-y-1">
          <p className="text-xs font-medium text-ink-muted">Cuối hội trường / Khu kỹ thuật FOH</p>
          <div className="flex flex-wrap gap-1">{back.map((f) => <FixtureBadge key={f.id} fixture={f} />)}</div>
        </div>
      )}
      {foyer.length > 0 && (
        <div className="rounded-control border border-dashed border-line bg-surface-2 px-2.5 py-2 space-y-1">
          <p className="text-xs font-medium text-ink-muted">Sảnh ngoài / Khu vực Tiệc trà</p>
          <div className="flex flex-wrap gap-1">{foyer.map((f) => <FixtureBadge key={f.id} fixture={f} />)}</div>
        </div>
      )}
    </div>
  );
}
