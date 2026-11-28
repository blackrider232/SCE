'use client';

import { useMemo, useState } from 'react';
import { Badge, Button, EmptyState, IconButton, PrintLink, QrCode, SectionCard, Tabs } from '@/components/ui';
import { useSettings } from '@/core/auth';
import { encodeCheckinPayload } from '@/core/checkin-code';
import { GUEST_GROUPS } from '@/core/vocab';
import type { Guest, RosterEntry } from '../contract';
import { printHref } from '../domain/print';
import { printSets, titleOrDefault } from '../domain/roster';
import type { GuestScreenData } from '../domain/screen';
import { GuestFormDialog } from './guest-form';

type Kind = 'namecards' | 'badges';

/** Where the guest sits, said plainly: no seat is "Chưa xếp ghế", never a zone the guest was not given. */
function SeatLabel({ g }: { g: RosterEntry }) {
  return g.seatCode ? <Badge tone="blue">{`Ghế ${g.seatCode}`}</Badge> : <span className="text-xs text-ink-muted">Chưa xếp ghế</span>;
}

/**
 * Sub-tab 2 (m4a §1.4): what will print. One set at a time (table tents or badges), one "print all" per set, and per
 * guest a paper preview with its seat, edit and single print as icons.
 */
export function PrintStudio({ data }: { data: GuestScreenData }) {
  const settings = useSettings();
  const [editing, setEditing] = useState<Guest | null>(null);
  const { event, roster, canWrite } = data;
  const vip = useMemo(() => new Set(data.vipSeats), [data.vipSeats]);
  const { namecards, badges } = printSets(roster, (code) => vip.has(code));
  const [kind, setKind] = useState<Kind>(namecards.length === 0 && badges.length > 0 ? 'badges' : 'namecards');
  const set = kind === 'namecards' ? namecards : badges;

  const tools = (g: RosterEntry, label: string) => (
    <div className="flex items-center justify-between gap-2">
      <SeatLabel g={g} />
      <div className="flex gap-1">
        {canWrite && <IconButton icon="pencil" label={`Sửa ${g.name}`} onClick={() => setEditing(g)} />}
        <Button variant="ghost" icon="printer" href={printHref(event.id, kind, { guest: g.id, preview: true })} newTab>{label}</Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" icon="arrow-left" href={`/events/${event.id}/guests`}>Danh sách khách mời</Button>
        <Tabs
          variant="segmented"
          value={kind}
          onChange={(v) => setKind(v as Kind)}
          items={[
            { id: 'namecards', label: 'Biển tên VIP', count: namecards.length },
            { id: 'badges', label: 'Thẻ đại biểu', count: badges.length },
          ]}
        />
      </div>

      <SectionCard
        title={kind === 'namecards' ? 'Biển tên để bàn chữ A' : 'Thẻ đại biểu có mã QR check-in'}
        subtitle={
          kind === 'namecards'
            ? 'Đại biểu được đánh dấu VIP của sự kiện hoặc ngồi khu VIP. Khổ 10 x 28 cm, gấp đôi trên A4 ngang, in 2 mặt.'
            : 'Các khách còn lại, trừ khách báo vắng. Khổ 9 x 13 cm, 4 thẻ một trang A4.'
        }
        icon={kind === 'namecards' ? 'star' : 'qr-code'}
        actions={set.length > 0 && <PrintLink href={printHref(event.id, kind, { preview: true })} label={kind === 'namecards' ? `In tất cả biển tên (${set.length})` : `In tất cả thẻ (${set.length})`} />}
      >
        {set.length === 0 ? (
          kind === 'namecards' ? (
            <EmptyState icon="star" title="Chưa có khách VIP" text="Đại biểu được đánh dấu VIP của sự kiện, hoặc khách xếp ghế ở khu VIP của hội trường, sẽ có biển tên để bàn tại đây." />
          ) : (
            <EmptyState icon="qr-code" title="Chưa có thẻ đại biểu" text="Các đại biểu không đánh dấu VIP sẽ có thẻ kèm mã QR check-in tại đây." />
          )
        ) : kind === 'namecards' ? (
          <ul className="grid gap-x-4 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
            {namecards.map((g) => (
              <li key={g.id} className="space-y-1.5">
                <TentPreview g={g} />
                {tools(g, 'In biển')}
              </li>
            ))}
          </ul>
        ) : (
          <ul className="grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {badges.map((g) => (
              <li key={g.id} className="space-y-1.5">
                <div className="overflow-hidden rounded-control border border-line bg-paper text-paper-ink">
                  <div className="border-b border-line px-3 py-1.5 text-center text-2xs">
                    <p className="font-bold">{settings.agencyShortName}</p>
                    <p className="truncate">{event.name}</p>
                  </div>
                  <div className="flex flex-col items-center gap-1 p-3 text-center">
                    <p className="text-2xs">{titleOrDefault(g)}</p>
                    <p className="text-sm font-bold uppercase break-words">{g.name}</p>
                    <p className="text-2xs">{g.organization}</p>
                    <Badge tone={GUEST_GROUPS[g.group].tone}>{GUEST_GROUPS[g.group].short}</Badge>
                    <QrCode payload={encodeCheckinPayload(event.id, g.id)} size={72} caption={g.checkinCode} />
                  </div>
                </div>
                {tools(g, 'In thẻ')}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      {editing && <GuestFormDialog eventId={event.id} guest={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** A small paper preview: the back face upside down, the fold, the front face. */
function TentPreview({ g }: { g: RosterEntry }) {
  return (
    <div className="rounded-control border border-line bg-paper px-3 py-2 text-center text-paper-ink">
      <div className="rotate-180">
        <p className="text-2xs uppercase">{titleOrDefault(g)}</p>
        <p className="text-sm font-bold uppercase">{g.name}</p>
      </div>
      <p className="my-1 border-y border-dashed border-paper-ink text-2xs text-paper-ink">Vạch gấp</p>
      <p className="text-2xs uppercase">{titleOrDefault(g)}</p>
      <p className="text-sm font-bold uppercase">{g.name}</p>
      <p className="text-2xs">{g.organization}</p>
    </div>
  );
}
