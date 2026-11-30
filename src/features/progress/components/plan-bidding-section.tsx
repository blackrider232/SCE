'use client';

// Displays live progress of bidding packages linked to this event from the Bidding module
// (`bidding`) right on Kế hoạch, and lets officers open Bidding with the event pre-selected
// or link existing bidding missions/packages.

import { useMemo, useState } from 'react';
import { z } from 'zod';
import {
  Badge, Button, Checkbox, Dialog, Form, FormField, ProgressBar, SectionCard, Select, useToast, useZodForm,
} from '@/components/ui';
import type { Vnd } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { formatVNDate } from '@/core/dates';
import { formatVnd } from '@/core/text';
import type { EventLinkedBidPackage, LinkableBidMission, PackageId } from '@/features/bidding';
import type { SceEvent } from '../contract';

export function LinkBiddingMissionDialog({
  event,
  missions,
  onClose,
}: {
  event: SceEvent;
  missions: ReadonlyArray<LinkableBidMission>;
  onClose: () => void;
}) {
  const run = useCommand();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const schema = z.object({ missionId: z.string().min(1) });
  const initialMissionId = missions[0]?.id ?? '';
  const form = useZodForm(schema, { defaultValues: { missionId: initialMissionId } });
  const selectedMissionId = form.watch('missionId');
  const mission = missions.find((m) => m.id === selectedMissionId) ?? missions[0];

  const [selectedIds, setSelectedIds] = useState<ReadonlySet<PackageId>>(
    () => new Set((missions[0]?.packages ?? []).filter((p) => p.canLink).map((p) => p.id)),
  );

  const onMissionChange = (nextId: string) => {
    form.setValue('missionId', nextId);
    const found = missions.find((m) => m.id === nextId);
    setSelectedIds(new Set((found?.packages ?? []).filter((p) => p.canLink).map((p) => p.id)));
  };

  const togglePkg = (id: PackageId, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const save = async () => {
    if (!mission) return;
    setBusy(true);
    try {
      const toLink = mission.packages.filter((p) => p.canLink && selectedIds.has(p.id) && p.eventId !== event.id);
      const toUnlink = mission.packages.filter((p) => p.canLink && !selectedIds.has(p.id) && p.eventId === event.id);
      let changed = 0;
      for (const p of toLink) {
        const ok = await run('bidding.packages.update', { id: p.id, version: p.version, patch: { eventId: event.id } }, { refresh: false });
        if (ok) changed += 1;
      }
      for (const p of toUnlink) {
        const ok = await run('bidding.packages.update', { id: p.id, version: p.version, patch: { eventId: null } }, { refresh: false });
        if (ok) changed += 1;
      }
      if (changed > 0) {
        toast.success(`Đã cập nhật liên kết ${changed} gói thầu với sự kiện`);
      } else {
        toast.info('Chưa có thay đổi liên kết nào.');
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      icon="briefcase"
      size="lg"
      title="Liên kết nhiệm vụ thuộc phân hệ Đấu thầu"
      subtitle={`Sự kiện: ${event.name}`}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button icon="check" loading={busy} onClick={() => void save()}>Lưu liên kết</Button>
        </>
      )}
    >
      <Form form={form} onSubmit={save} className="space-y-4">
        <FormField label="Chọn nhiệm vụ đấu thầu" name="missionId" hint="Các gói thầu thuộc nhiệm vụ đã chọn được tick sẵn; bỏ tick nếu muốn tách riêng.">
          <Select
            name="missionId"
            value={selectedMissionId}
            onChange={(val) => onMissionChange(val)}
            options={missions.map((m) => ({
              value: m.id,
              label: `${m.name} (${m.packages.length} gói · ${m.ownerName})`,
            }))}
          />
        </FormField>
        {mission && (
          <div className="space-y-2 rounded-control border border-line bg-surface-2 p-3">
            <p className="text-xs font-medium text-ink-muted">Danh sách gói thầu trong nhiệm vụ</p>
            {mission.packages.length === 0 ? (
              <p className="text-sm text-ink-muted">Nhiệm vụ này chưa có gói thầu nào.</p>
            ) : (
              <ul className="space-y-2">
                {mission.packages.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-2 rounded-control bg-surface px-3 py-2">
                    <Checkbox
                      name={`pkg-${p.id}`}
                      checked={selectedIds.has(p.id)}
                      disabled={!p.canLink}
                      onChange={(checked) => togglePkg(p.id, checked)}
                      label={p.name}
                      description={[
                        p.ownerName,
                        p.budget ? `Dự toán: ${formatVnd(p.budget as Vnd)}` : '',
                        p.eventId === event.id ? 'Đang gắn sự kiện này' : p.eventId ? 'Đang gắn sự kiện khác' : '',
                        !p.canLink ? 'Bạn không có quyền sửa gói này' : '',
                      ].filter(Boolean).join(' · ')}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Form>
    </Dialog>
  );
}

export function PlanBiddingSection({
  event,
  linkedBidPackages,
  linkableBidMissions,
}: {
  event: SceEvent;
  linkedBidPackages: ReadonlyArray<EventLinkedBidPackage>;
  linkableBidMissions: ReadonlyArray<LinkableBidMission>;
}) {
  const run = useCommand();
  const [linking, setLinking] = useState(false);

  const pkgRefById = useMemo(
    () => new Map(linkableBidMissions.flatMap((m) => m.packages.map((p) => [p.id, p]))),
    [linkableBidMissions],
  );

  const unlinkPackage = async (lp: EventLinkedBidPackage) => {
    const ref = pkgRefById.get(lp.id);
    const ver = lp.version ?? ref?.version;
    if (!ver) return;
    await run('bidding.packages.update', { id: lp.id, version: ver, patch: { eventId: null } }, { success: `Đã gỡ liên kết gói "${lp.name}"` });
  };

  return (
    <SectionCard
      title="Tiến độ gói thầu liên kết (Phân hệ Đấu thầu)"
      subtitle="Tự động đồng bộ tiến độ các gói thầu do cán bộ chủ trì đấu thầu tạo và gắn với sự kiện này"
      icon="briefcase"
      actions={(
        <div className="flex flex-wrap gap-2">
          {linkableBidMissions.length > 0 && (
            <Button variant="ghost" icon="plus" onClick={() => setLinking(true)}>
              Liên kết gói thầu có sẵn
            </Button>
          )}
          <Button variant="secondary" icon="briefcase" href={`/bidding?event=${event.id}`}>
            Mở phân hệ Đấu thầu
          </Button>
        </div>
      )}
    >
      {linkedBidPackages.length === 0 ? (
        <p className="text-sm text-ink-muted">
          Chưa có gói thầu nào liên kết với sự kiện này. Cán bộ chủ trì đấu thầu có thể bấm <strong>&ldquo;Mở phân hệ Đấu thầu&rdquo;</strong> để tạo gói thầu và chọn gắn với sự kiện <em>{event.name}</em>, hoặc bấm <strong>&ldquo;Liên kết gói thầu có sẵn&rdquo;</strong>.
        </p>
      ) : (
        <ul className="space-y-3">
          {linkedBidPackages.map((lp) => {
            const canUnlink = Boolean(pkgRefById.get(lp.id)?.canLink && (lp.version ?? pkgRefById.get(lp.id)?.version));
            const statusTone = lp.completed ? 'emerald' : lp.overdueSteps > 0 ? 'red' : 'blue';
            const statusLabel = lp.completed ? 'Hoàn thành' : lp.overdueSteps > 0 ? `Chậm ${lp.overdueSteps} bước` : 'Đang thực hiện';
            return (
              <li key={lp.id} className="rounded-control border border-line bg-surface-2 p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{lp.name}</span>
                      <Badge tone={statusTone}>{statusLabel}</Badge>
                    </div>
                    <p className="text-xs text-ink-muted">
                      {[
                        lp.missionTitle ? `Nhiệm vụ: ${lp.missionTitle}` : '',
                        `Chủ trì: ${lp.ownerName}`,
                        lp.department ?? '',
                        lp.contractor ? `Nhà thầu: ${lp.contractor}` : '',
                      ].filter(Boolean).join(' · ')}
                    </p>
                    {(lp.budget !== null || lp.winningBid !== null) && (
                      <p className="text-xs text-ink-2">
                        {[
                          lp.budget !== null ? `Dự toán: ${formatVnd(lp.budget)}` : '',
                          lp.winningBid !== null ? `Giá trúng: ${formatVnd(lp.winningBid)}` : '',
                        ].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="ghost" icon="external-link" href={`/bidding?pkg=${lp.id}`}>
                      Xem ở Đấu thầu
                    </Button>
                    {canUnlink && (
                      <Button variant="ghost" icon="x" onClick={() => void unlinkPackage(lp)}>
                        Gỡ liên kết
                      </Button>
                    )}
                  </div>
                </div>
                <div className="mt-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
                    <span className="tabular-nums">Tiến độ: {lp.doneSteps}/{lp.totalSteps} bước</span>
                    {lp.currentStepName && (
                      <span>
                        Bước hiện tại: <strong className="text-ink">{lp.currentStepName}</strong>
                        {lp.nextDeadline ? ` (hạn ${formatVNDate(lp.nextDeadline)})` : ''}
                      </span>
                    )}
                  </div>
                  <ProgressBar value={lp.doneSteps} max={Math.max(lp.totalSteps, 1)} label={lp.name} compact />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {linking && (
        <LinkBiddingMissionDialog event={event} missions={linkableBidMissions} onClose={() => setLinking(false)} />
      )}
    </SectionCard>
  );
}
