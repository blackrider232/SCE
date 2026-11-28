'use client';

import { useMemo, useState } from 'react';
import { Badge, Button, EmptyState, RowMenu, SectionCard, useDialogs, useToast } from '@/components/ui';
import { newId, type HallTemplateId, type SeatCode, type Version } from '@/core/brand';
import { useCommand } from '@/core/commands';
import type { FixturePosition, FixtureType, HallFixture, HallShape, HallShapeKind, HallTemplate, HallZone } from '../contract';
import { computeCinemaLayout, fixtureCoords } from '../domain/cinema-geometry';
import {
  addSeatAtPoint, addSeatRowToHall, alignSeatCodes, createHallShape, DEFAULT_SINGLE_FLOOR, DEFAULT_TWO_FLOORS,
  formatCount, hallCapacity, normalizeHallLayoutConfig, removeSeatCodes,
  resizeSeatLayout, setSeatCoordinates,
} from '../domain/halls';
import type { HallTemplateDraft } from '../domain/schemas';
import { HallCinemaMap } from './hall-cinema-map';
import { HallGeneratorDialog } from './hall-generator-dialog';
import { HallStudioPanel } from './hall-studio-panel';
import { fixtureSummary } from './hall-schematic';

type EditSession =
  | { kind: 'edit'; id: HallTemplateId; version: Version; draft: HallTemplateDraft; dirty: boolean }
  | { kind: 'create'; draft: HallTemplateDraft; dirty: boolean };

const DEFAULT_STUDIO_FIXTURE: Readonly<Record<FixtureType, { label: string; position: FixturePosition; x: number; y: number; rotation: number; width: number }>> = {
  backdrop: { label: 'Backdrop sân khấu', position: 'stage_center', x: 500, y: 40, rotation: 0, width: 280 },
  led: { label: 'Màn LED chính', position: 'stage_center', x: 500, y: 48, rotation: 0, width: 300 },
  side_screen: { label: 'Màn phụ hội trường', position: 'stage_left', x: 140, y: 92, rotation: -24, width: 112 },
  speaker: { label: 'Loa hội trường', position: 'stage_left', x: 210, y: 86, rotation: -15, width: 48 },
  standee: { label: 'Standee chào mừng', position: 'wall_left', x: 74, y: 260, rotation: 0, width: 48 },
  podium: { label: 'Bục phát biểu', position: 'stage_right', x: 740, y: 96, rotation: 0, width: 58 },
  other: { label: 'Thiết bị khác', position: 'hall_back', x: 500, y: 420, rotation: 0, width: 84 },
};

const neutralZone = (z: HallZone): HallZone => ({
  ...z,
  color: 'slate',
  assignedGroup: 'all',
  vipZone: false,
  floor: z.floor ?? 1,
  seatLayout: resizeSeatLayout(z.seatLayout, z.seatCount),
});

function toEditableDraft(t: HallTemplate): HallTemplateDraft {
  const zones = t.zones.map(neutralZone);
  return {
    name: t.name,
    location: t.location,
    description: t.description,
    zones,
    layoutConfig: normalizeHallLayoutConfig(t.layoutConfig, zones),
  };
}

function makeFixtureId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `fx-${crypto.randomUUID().slice(0, 8)}`
    : `fx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** "Hội trường mẫu": unified interactive cinema studio for previewing, quick-generating, and visually editing halls. */
export function AdminHalls({ templates, usage }: { templates: ReadonlyArray<HallTemplate>; usage: Readonly<Record<string, number>> }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const toast = useToast();

  const [selectedId, setSelectedId] = useState<HallTemplateId | null>(() => templates[0]?.id ?? null);
  const [session, setSession] = useState<EditSession | null>(null);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [floorFilter, setFloorFilter] = useState<'all' | number>('all');
  const [designTool, setDesignTool] = useState<'select' | 'add_seat'>('select');
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [selectedSeatCodes, setSelectedSeatCodes] = useState<ReadonlySet<SeatCode>>(() => new Set());
  const [saving, setSaving] = useState(false);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === selectedId) ?? templates[0] ?? null,
    [templates, selectedId],
  );

  const displayedHall = useMemo(() => {
    if (session) return session.draft;
    if (!activeTemplate) return null;
    return {
      name: activeTemplate.name,
      location: activeTemplate.location,
      description: activeTemplate.description,
      zones: activeTemplate.zones,
      layoutConfig: normalizeHallLayoutConfig(activeTemplate.layoutConfig, activeTemplate.zones),
    };
  }, [session, activeTemplate]);

  const layoutConfig = useMemo(
    () => (displayedHall ? normalizeHallLayoutConfig(displayedHall.layoutConfig, displayedHall.zones) : null),
    [displayedHall],
  );
  const cinema = useMemo(
    () => (displayedHall && layoutConfig ? computeCinemaLayout({ zones: displayedHall.zones, layoutConfig }) : null),
    [displayedHall, layoutConfig],
  );

  const resetStudioSelection = () => {
    setDesignTool('select');
    setSelectedFixtureId(null);
    setSelectedShapeId(null);
    setSelectedSeatCodes(new Set());
  };

  const confirmDiscardIfDirty = async () => {
    if (!session || !session.dirty) return true;
    return dialogs.confirm({
      title: 'Hủy các thay đổi chưa lưu?',
      text: 'Sơ đồ hội trường có thay đổi chưa lưu. Nếu thoát lúc này, các chỉnh sửa vừa làm sẽ không được ghi lại.',
      confirmLabel: 'Hủy thay đổi',
      cancelLabel: 'Tiếp tục sửa',
      tone: 'warning',
    });
  };

  const selectTemplateTab = async (id: HallTemplateId) => {
    if (session) {
      const ok = await confirmDiscardIfDirty();
      if (!ok) return;
      setSession(null);
      resetStudioSelection();
    }
    setSelectedId(id);
    setFloorFilter('all');
  };

  const startEditing = () => {
    if (!activeTemplate) return;
    resetStudioSelection();
    setSession({
      kind: 'edit',
      id: activeTemplate.id,
      version: activeTemplate.version,
      draft: toEditableDraft(activeTemplate),
      dirty: false,
    });
  };

  const cancelEditing = async () => {
    if (!(await confirmDiscardIfDirty())) return;
    setSession(null);
    resetStudioSelection();
  };

  const updateDraft = (updater: (prev: HallTemplateDraft) => HallTemplateDraft) => {
    setSession((prev) => (prev ? { ...prev, draft: updater(prev.draft), dirty: true } : null));
  };

  const saveSession = async () => {
    if (!session) return;
    const trimmedName = session.draft.name.trim();
    if (!trimmedName) {
      await dialogs.alert({ title: 'Thiếu thông tin', text: 'Vui lòng nhập tên hội trường mẫu.' });
      return;
    }
    const cleanZones = session.draft.zones.map(neutralZone);
    const cleanDraft: HallTemplateDraft = {
      name: trimmedName,
      location: session.draft.location.trim(),
      description: session.draft.description.trim(),
      zones: cleanZones,
      layoutConfig: normalizeHallLayoutConfig(session.draft.layoutConfig, cleanZones),
    };
    setSaving(true);
    try {
      const done = session.kind === 'edit'
        ? await run('venue.updateHallTemplate', { id: session.id, version: session.version, draft: cleanDraft }, { success: `Đã lưu hội trường mẫu: ${cleanDraft.name}` })
        : await run('venue.createHallTemplate', { id: newId<'HallTemplate'>(), draft: cleanDraft }, { success: `Đã tạo hội trường mẫu: ${cleanDraft.name}` });
      if (done) {
        setSelectedId(done.id);
        setSession(null);
        resetStudioSelection();
      }
    } finally {
      setSaving(false);
    }
  };

  const restore = async () => {
    if (session && !(await confirmDiscardIfDirty())) return;
    const ok = await dialogs.confirm({
      title: 'Khôi phục hội trường mẫu?',
      text: 'Hai hội trường chuẩn ban hành (Trung tâm Hội nghị Quốc gia (NCC) và Hội trường Tầng 3 UBND Thành phố) trở về cấu trúc vật lý gốc. Các hội trường mẫu tự tạo được giữ nguyên.',
      confirmLabel: 'Khôi phục ngay',
      cancelLabel: 'Hủy',
    });
    if (ok) {
      setSession(null);
      resetStudioSelection();
      await run('venue.restoreDefaultHallTemplates', {}, { success: 'Đã khôi phục hội trường mẫu ban hành' });
    }
  };

  const remove = async (t: HallTemplate) => {
    const used = usage[t.id] ?? 0;
    const ok = await dialogs.confirm({
      title: `Xóa hội trường "${t.name}"?`,
      text: used > 0
        ? `${used} sự kiện đang dùng mẫu này và giữ nguyên sơ đồ đã sao chép. Hội trường mẫu sẽ bị xóa khỏi danh sách chọn của hệ thống.`
        : 'Hội trường mẫu này sẽ bị xóa khỏi danh sách chọn của hệ thống.',
      confirmLabel: 'Đồng ý xóa',
      cancelLabel: 'Hủy',
      tone: 'danger',
    });
    if (ok) {
      const removed = await run('venue.deleteHallTemplate', { id: t.id, version: t.version }, { success: `Đã xóa hội trường mẫu: ${t.name}` });
      if (removed !== undefined) {
        const nextFirst = templates.find((x) => x.id !== t.id)?.id ?? null;
        setSelectedId(nextFirst);
      }
    }
  };

  const handleToggleFloors = (twoFloors: boolean) => {
    if (!session) return;
    updateDraft((prev) => {
      const cfg = normalizeHallLayoutConfig(prev.layoutConfig, prev.zones);
      const nextFloors = twoFloors
        ? [cfg.floors[0] ?? { ...DEFAULT_TWO_FLOORS[0]! }, cfg.floors[1] ?? { ...DEFAULT_TWO_FLOORS[1]! }]
        : [cfg.floors[0] ?? { ...DEFAULT_SINGLE_FLOOR[0]! }];
      const nextZones = prev.zones.map((z) => ({ ...z, floor: twoFloors ? (z.floor ?? 1) : 1 }));
      const nextFixtures = cfg.fixtures.map((f) => ({ ...f, floor: twoFloors ? f.floor : 1 }));
      const nextShapes = (cfg.shapes ?? []).map((s) => ({ ...s, floor: twoFloors ? s.floor : 1 }));
      return { ...prev, zones: nextZones, layoutConfig: { ...cfg, floors: nextFloors, fixtures: nextFixtures, shapes: nextShapes } };
    });
    if (!twoFloors && floorFilter === 2) setFloorFilter('all');
  };

  const handleAddFixture = (type: FixtureType) => {
    if (!session || !layoutConfig) return;
    const preset = DEFAULT_STUDIO_FIXTURE[type];
    const nextFloor = floorFilter === 'all' ? 1 : floorFilter;
    const next: HallFixture = {
      id: makeFixtureId(),
      type,
      label: preset.label,
      position: preset.position,
      floor: nextFloor,
      note: '',
      x: preset.x,
      y: Math.min((cinema?.height ?? 560) - 36, preset.y),
      rotation: preset.rotation,
      width: preset.width,
    };
    updateDraft((prev) => {
      const cfg = normalizeHallLayoutConfig(prev.layoutConfig, prev.zones);
      return { ...prev, layoutConfig: { ...cfg, fixtures: [...cfg.fixtures, next] } };
    });
    setSelectedSeatCodes(new Set());
    setSelectedShapeId(null);
    setSelectedFixtureId(next.id);
    setDesignTool('select');
  };

  const handleAddShape = (kind: HallShapeKind) => {
    if (!session) return;
    const nextFloor = floorFilter === 'all' ? 1 : floorFilter;
    const next = createHallShape(kind, nextFloor, cinema?.height ?? 600);
    updateDraft((prev) => {
      const cfg = normalizeHallLayoutConfig(prev.layoutConfig, prev.zones);
      return { ...prev, layoutConfig: { ...cfg, shapes: [...(cfg.shapes ?? []), next] } };
    });
    setSelectedSeatCodes(new Set());
    setSelectedFixtureId(null);
    setSelectedShapeId(next.id);
    setDesignTool('select');
  };

  const handleUpdateShape = (id: string, patch: Partial<HallShape>) => {
    updateDraft((prev) => {
      const cfg = normalizeHallLayoutConfig(prev.layoutConfig, prev.zones);
      return {
        ...prev,
        layoutConfig: { ...cfg, shapes: (cfg.shapes ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)) },
      };
    });
  };

  const handleDuplicateShape = (id: string) => {
    if (!session || !layoutConfig || !cinema) return;
    const src = (layoutConfig.shapes ?? []).find((s) => s.id === id);
    if (!src) return;
    const copy: HallShape = {
      ...src,
      id: `sh-${makeFixtureId().slice(3)}`,
      x: Math.min(cinema.width - 36, Math.round(src.x + 28)),
      y: Math.min(cinema.height - 28, Math.round(src.y + 24)),
    };
    updateDraft((prev) => {
      const cfg = normalizeHallLayoutConfig(prev.layoutConfig, prev.zones);
      return { ...prev, layoutConfig: { ...cfg, shapes: [...(cfg.shapes ?? []), copy] } };
    });
    setSelectedShapeId(copy.id);
  };

  const handleRemoveShape = (id: string) => {
    updateDraft((prev) => {
      const cfg = normalizeHallLayoutConfig(prev.layoutConfig, prev.zones);
      return { ...prev, layoutConfig: { ...cfg, shapes: (cfg.shapes ?? []).filter((s) => s.id !== id) } };
    });
    if (selectedShapeId === id) setSelectedShapeId(null);
  };

  const handleDuplicateFixture = (id: string) => {
    if (!session || !layoutConfig || !cinema) return;
    const src = layoutConfig.fixtures.find((f) => f.id === id);
    if (!src) return;
    const fc = fixtureCoords(src, cinema);
    const copy: HallFixture = {
      ...src,
      id: makeFixtureId(),
      label: `${src.label} (bản sao)`,
      x: Math.min(cinema.width - 36, Math.round(fc.x + 28)),
      y: Math.min(cinema.height - 28, Math.round(fc.y + 24)),
    };
    updateDraft((prev) => {
      const cfg = normalizeHallLayoutConfig(prev.layoutConfig, prev.zones);
      return { ...prev, layoutConfig: { ...cfg, fixtures: [...cfg.fixtures, copy] } };
    });
    setSelectedFixtureId(copy.id);
  };

  const handlePlaceSeatAt = (x: number, y: number, preferredFloor?: number) => {
    if (!session) return;
    const floor = preferredFloor ?? (floorFilter === 'all' ? 1 : floorFilter);
    const { zones: nextZones, addedCode } = addSeatAtPoint(session.draft.zones, { x, y, floor });
    if (!addedCode) {
      toast.info('Đã đạt giới hạn tối đa số phân khu/ghế của hội trường.');
      return;
    }
    updateDraft((prev) => ({ ...prev, zones: nextZones }));
    setSelectedFixtureId(null);
    setSelectedSeatCodes(new Set([addedCode]));
  };

  const handleAddRow = (count: number, floor: number) => {
    if (!session || !cinema) return;
    const maxYOnFloor = cinema.seats
      .filter((s) => s.floor === floor)
      .reduce((m, s) => Math.max(m, s.y), 140);
    const { zones: nextZones, addedCodes } = addSeatRowToHall(session.draft.zones, {
      count,
      floor,
      y: maxYOnFloor + 30,
      width: cinema.width,
      aisles: 1,
    });
    if (addedCodes.length === 0) {
      toast.info('Đã đạt giới hạn 26 khu/hàng trong một hội trường.');
      return;
    }
    updateDraft((prev) => ({ ...prev, zones: nextZones }));
    setSelectedFixtureId(null);
    setSelectedSeatCodes(new Set(addedCodes));
    setDesignTool('select');
  };

  const handleMoveSelectedSeats = (dx: number, dy: number) => {
    if (!session || !cinema || selectedSeatCodes.size === 0) return;
    const updates = cinema.seats
      .filter((s) => selectedSeatCodes.has(s.code))
      .map((s) => ({
        code: s.code,
        x: Math.round(Math.max(32, Math.min(cinema.width - 32 - s.w, s.x + dx))),
        y: Math.round(Math.max(24, Math.min(cinema.height - 24 - s.h, s.y + dy))),
      }));
    updateDraft((prev) => ({ ...prev, zones: setSeatCoordinates(prev.zones, updates) }));
  };

  const handleAlignSelectedSeats = (mode: 'align-y' | 'distribute-x') => {
    if (!session || !cinema) return;
    updateDraft((prev) => ({ ...prev, zones: alignSeatCodes(prev.zones, cinema.seats, selectedSeatCodes, mode) }));
  };

  const handleRemoveSelectedSeats = async () => {
    if (!session || selectedSeatCodes.size === 0) return;
    const nextZones = removeSeatCodes(session.draft.zones, selectedSeatCodes);
    if (!nextZones) {
      await dialogs.alert({ title: 'Lưu ý', text: 'Hội trường phải còn ít nhất 1 ghế.' });
      return;
    }
    updateDraft((prev) => ({ ...prev, zones: nextZones }));
    setSelectedSeatCodes(new Set());
  };

  const seatsTotal = displayedHall ? hallCapacity(displayedHall.zones) : 0;
  const activeUsage = activeTemplate ? (usage[activeTemplate.id] ?? 0) : 0;
  const twoOrMoreFloors = (layoutConfig?.floors.length ?? 1) >= 2;
  const activeFloor = floorFilter === 'all' || !layoutConfig?.floors.some((f) => f.level === floorFilter) ? 'all' : floorFilter;
  const allCatalogSeats = templates.reduce((sum, t) => sum + hallCapacity(t.zones), 0);

  if (!displayedHall || !layoutConfig || !cinema) {
    return (
      <div className="space-y-4">
        <EmptyState
          icon="building"
          title="Chưa có hội trường mẫu"
          text="Khôi phục hai hội trường ban hành (NCC, UBND TP Tầng 3) hoặc thêm hội trường mới dưới dạng rạp chiếu phim."
          action={(
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon="refresh" onClick={() => void restore()}>Khôi phục mặc định</Button>
              <Button icon="plus" onClick={() => setGeneratorOpen(true)}>Thêm hội trường</Button>
            </div>
          )}
        />
        {generatorOpen && (
          <HallGeneratorDialog
            onClose={() => setGeneratorOpen(false)}
            onGenerate={(draft) => {
              setGeneratorOpen(false);
              resetStudioSelection();
              setSession({ kind: 'create', draft, dirty: true });
            }}
          />
        )}
      </div>
    );
  }

  const canvasCard = (
    <SectionCard
      title={displayedHall.name || 'Hội trường mới'}
      icon="building"
      subtitle={displayedHall.location || 'Chưa cập nhật địa điểm'}
      actions={(
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="blue" icon="armchair">{formatCount(seatsTotal)} ghế</Badge>
          {twoOrMoreFloors && <Badge tone="purple" icon="layers">{layoutConfig.floors.length} tầng</Badge>}
          {!session && activeTemplate && (
            <Badge tone="slate">
              {activeUsage > 0 ? `${activeUsage} sự kiện` : 'Chưa dùng'}
            </Badge>
          )}
        </div>
      )}
    >
      <div className="space-y-3">
        {(displayedHall.description || layoutConfig.fixtures.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
            <span className="min-w-0 truncate" title={displayedHall.description}>{displayedHall.description}</span>
            <span className="shrink-0 text-ink-muted">{fixtureSummary(layoutConfig.fixtures)}</span>
          </div>
        )}

        {twoOrMoreFloors && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo tầng">
            <Button
              type="button"
              variant={activeFloor === 'all' ? 'primary' : 'secondary'}
              onClick={() => setFloorFilter('all')}
            >
              Toàn cảnh ({layoutConfig.floors.length} tầng · {formatCount(seatsTotal)} ghế)
            </Button>
            {layoutConfig.floors.map((fl) => {
              const floorSeats = displayedHall.zones
                .filter((z) => (z.floor ?? 1) === fl.level)
                .reduce((sum, z) => sum + z.seatCount, 0);
              return (
                <Button
                  key={fl.level}
                  type="button"
                  variant={activeFloor === fl.level ? 'primary' : 'secondary'}
                  onClick={() => setFloorFilter(fl.level)}
                >
                  {fl.name} ({formatCount(floorSeats)})
                </Button>
              );
            })}
          </div>
        )}

        {session && designTool === 'add_seat' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface-2 px-3 py-2 text-xs text-ink-2">
            <span><strong>Chế độ đặt ghế:</strong> Bấm vào bất kỳ vị trí trống nào trên sơ đồ để đặt thêm ghế mới.</span>
            <Button type="button" variant="secondary" onClick={() => setDesignTool('select')}>Quay lại chọn &amp; kéo thả</Button>
          </div>
        )}

        <HallCinemaMap
          hall={{ zones: displayedHall.zones, layoutConfig }}
          mode={session ? 'design' : 'seat'}
          activeFloor={activeFloor}
          interactive={Boolean(session)}
          designTool={designTool}
          selectedFixtureId={selectedFixtureId}
          selectedShapeId={selectedShapeId}
          selectedSeatCodes={selectedSeatCodes}
          onSelectFixture={(id) => {
            setSelectedFixtureId(id);
            if (id) {
              setSelectedShapeId(null);
              setSelectedSeatCodes(new Set());
            }
          }}
          onMoveFixture={(id, x, y) => {
            updateDraft((prev) => {
              const cfg = normalizeHallLayoutConfig(prev.layoutConfig, prev.zones);
              return { ...prev, layoutConfig: { ...cfg, fixtures: cfg.fixtures.map((f) => (f.id === id ? { ...f, x, y } : f)) } };
            });
          }}
          onSelectShape={(id) => {
            setSelectedShapeId(id);
            if (id) {
              setSelectedFixtureId(null);
              setSelectedSeatCodes(new Set());
            }
          }}
          onMoveShape={(id, x, y) => handleUpdateShape(id, { x, y })}
          onResizeShape={(id, width, height) => handleUpdateShape(id, { width, height })}
          onSelectSeats={(codes) => {
            setSelectedSeatCodes(new Set(codes));
            if (codes.length > 0) {
              setSelectedFixtureId(null);
              setSelectedShapeId(null);
            }
          }}
          onMoveSeats={(moves) => {
            updateDraft((prev) => ({ ...prev, zones: setSeatCoordinates(prev.zones, moves) }));
          }}
          onPlaceSeatAt={(x, y) => handlePlaceSeatAt(x, y)}
        />
      </div>
    </SectionCard>
  );

  return (
    <div className="space-y-3">
      {/* Top Studio Bar: Hall switcher + Unified Edit/Create/Restore actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface px-3 py-2 shadow-card">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Danh sách hội trường mẫu">
          {templates.map((t) => {
            const isSelected = !session?.kind || session.kind === 'edit' ? activeTemplate?.id === t.id : false;
            return (
              <Button
                key={t.id}
                type="button"
                variant={isSelected ? 'primary' : 'secondary'}
                onClick={() => void selectTemplateTab(t.id)}
              >
                {t.name} ({formatCount(hallCapacity(t.zones))})
              </Button>
            );
          })}
          {session?.kind === 'create' && (
            <Button type="button" variant="primary">
              {session.draft.name || 'Hội trường mới'} ({formatCount(seatsTotal)})
            </Button>
          )}
          <span className="ml-1 text-xs text-ink-muted">
            {templates.length} mẫu · {formatCount(allCatalogSeats)} ghế
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {session ? (
            <>
              <Button type="button" variant="secondary" onClick={() => void cancelEditing()}>Hủy</Button>
              <Button type="button" icon="check" loading={saving} onClick={() => void saveSession()}>Lưu hội trường</Button>
            </>
          ) : (
            <>
              {activeTemplate && (
                <Button type="button" icon="pencil" onClick={startEditing}>Chỉnh sửa</Button>
              )}
              <Button type="button" variant="secondary" icon="plus" onClick={() => setGeneratorOpen(true)}>Thêm hội trường</Button>
              <Button type="button" variant="secondary" icon="refresh" onClick={() => void restore()}>Khôi phục mặc định</Button>
              {activeTemplate && (
                <RowMenu
                  label={`Thao tác với ${activeTemplate.name}`}
                  items={[
                    {
                      id: 'delete',
                      label: 'Xóa hội trường mẫu',
                      icon: 'trash',
                      tone: 'danger',
                      disabled: templates.length <= 1,
                      onSelect: () => void remove(activeTemplate),
                    },
                  ]}
                />
              )}
            </>
          )}
        </div>
      </div>

      {/* Main Cinema Canvas + Right-hand Studio Panel when Editing */}
      {session ? (
        <div className="space-y-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-4 lg:space-y-0">
          <div className="min-w-0 lg:col-span-8">{canvasCard}</div>
          <div className="min-w-0 lg:col-span-4 lg:sticky lg:top-16">
            <HallStudioPanel
              draft={session.draft}
              layoutConfig={layoutConfig}
              cinemaWidth={cinema.width}
              cinemaHeight={cinema.height}
              renderedSeats={cinema.seats}
              designTool={designTool}
              selectedFixtureId={selectedFixtureId}
              selectedShapeId={selectedShapeId}
              selectedSeatCodes={selectedSeatCodes}
              onChangeTool={setDesignTool}
              onUpdateMeta={(patch) => updateDraft((prev) => ({ ...prev, ...patch }))}
              onToggleFloors={handleToggleFloors}
              onAddSingleSeat={(floor) => {
                const maxY = cinema.seats.filter((s) => s.floor === floor).reduce((m, s) => Math.max(m, s.y), 140);
                setSelectedShapeId(null);
                handlePlaceSeatAt(Math.round(cinema.width / 2), Math.min(cinema.height - 48, maxY + 30), floor);
              }}
              onAddRow={handleAddRow}
              onAddFixture={handleAddFixture}
              onAddShape={handleAddShape}
              onSelectFixture={(id) => {
                setSelectedFixtureId(id);
                if (id) {
                  setSelectedShapeId(null);
                  setSelectedSeatCodes(new Set());
                }
              }}
              onUpdateFixture={(id, patch) => {
                updateDraft((prev) => {
                  const cfg = normalizeHallLayoutConfig(prev.layoutConfig, prev.zones);
                  return {
                    ...prev,
                    layoutConfig: { ...cfg, fixtures: cfg.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f)) },
                  };
                });
              }}
              onDuplicateFixture={handleDuplicateFixture}
              onRemoveFixture={(id) => {
                updateDraft((prev) => {
                  const cfg = normalizeHallLayoutConfig(prev.layoutConfig, prev.zones);
                  return { ...prev, layoutConfig: { ...cfg, fixtures: cfg.fixtures.filter((f) => f.id !== id) } };
                });
                if (selectedFixtureId === id) setSelectedFixtureId(null);
              }}
              onSelectShape={(id) => {
                setSelectedShapeId(id);
                if (id) {
                  setSelectedFixtureId(null);
                  setSelectedSeatCodes(new Set());
                }
              }}
              onUpdateShape={handleUpdateShape}
              onDuplicateShape={handleDuplicateShape}
              onRemoveShape={handleRemoveShape}
              onMoveSelectedSeats={handleMoveSelectedSeats}
              onAlignSelectedSeats={handleAlignSelectedSeats}
              onRemoveSelectedSeats={() => void handleRemoveSelectedSeats()}
              onClearSeatSelection={() => setSelectedSeatCodes(new Set())}
            />
          </div>
        </div>
      ) : (
        canvasCard
      )}

      {generatorOpen && (
        <HallGeneratorDialog
          onClose={() => setGeneratorOpen(false)}
          onGenerate={(draft) => {
            setGeneratorOpen(false);
            setFloorFilter('all');
            resetStudioSelection();
            setSession({ kind: 'create', draft, dirty: true });
          }}
        />
      )}
    </div>
  );
}
