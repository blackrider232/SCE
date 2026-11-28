'use client';

// "Nhật ký gửi": one row per recipient per campaign, as Gmail answered. Rows
// imported from the old app say so: its sandbox marked unsent mail as sent.
// "Đang gửi" is a claim with no answer yet: a run in progress, or one that
// stopped with that message in flight within the last 30 minutes; after that
// lease the message reads "Không rõ đã gửi" (shownDeliveries).
// "Không rõ đã gửi" is a send whose answer was lost: nothing sends it again
// until an officer checks the Sent folder and confirms it did not go.

import { useState } from 'react';
import { Alert, Badge, Button, DataTable, FilterBar, StatStrip, useDialogs, type Column } from '@/components/ui';
import { useCommand } from '@/core/commands';
import { formatVNTime } from '@/core/dates';
import { matchesQuery } from '@/core/text';
import type { DeliveryLogData, DeliveryLogRow } from '../domain/screen';
import { InvitationTabs } from './invitation-tabs';

const STATUS_ORDER: Record<DeliveryLogRow['status'], number> = { error: 0, unknown: 1, queued: 2, sending: 2, sent: 3 };

const STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'sent', label: 'Đã gửi' },
  { value: 'error', label: 'Lỗi' },
  { value: 'unknown', label: 'Không rõ đã gửi' },
  { value: 'queued', label: 'Đang gửi' },
];

function StatusCell({ row }: { row: DeliveryLogRow }) {
  if (row.status === 'sent') return <Badge tone={row.imported ? 'slate' : 'emerald'} icon="circle-check">{row.imported ? 'Đã gửi (phần mềm cũ)' : 'Đã gửi'}</Badge>;
  if (row.status === 'queued' || row.status === 'sending') return <Badge tone="amber" icon="clock">Đang gửi</Badge>;
  if (row.status === 'unknown') return <Badge tone="amber" icon="alert-triangle">Không rõ đã gửi</Badge>;
  return <Badge tone="rose" icon="circle-x">Lỗi</Badge>;
}

export function DeliveryLog({ data }: { data: DeliveryLogData }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [campaign, setCampaign] = useState('all');
  const rows = data.rows.filter((r) => (status === 'all' || r.status === status || (status === 'queued' && r.status === 'sending')) && (campaign === 'all' || r.campaignId === campaign) && matchesQuery(q, r.recipientName, r.email, r.subject, r.error));
  const failedCampaign = campaign !== 'all' && data.rows.some((r) => r.campaignId === campaign && r.status === 'error') ? campaign : null;
  const sent = data.rows.filter((r) => r.status === 'sent').length;
  const failed = data.rows.filter((r) => r.status === 'error').length;
  const unclear = data.rows.filter((r) => r.status === 'unknown').length;

  const markNotSent = async (r: DeliveryLogRow) => {
    const ok = await dialogs.confirm({
      title: 'Xác nhận thư chưa được gửi?',
      text: `Chỉ xác nhận khi mục Đã gửi của hòm thư ${r.senderEmail} không có thư "${r.subject}" tới ${r.email}. Sau khi xác nhận, thư này có thể được gửi lại; nếu thư thật ra đã đi, người nhận sẽ nhận hai lần.`,
      confirmLabel: 'Xác nhận chưa gửi',
      tone: 'warning',
    });
    if (ok) await run('comms.markNotSent', { eventId: data.event.id, campaignId: r.campaignId, emails: [r.email] }, { success: 'Đã xác nhận thư chưa gửi. Có thể gửi lại thư lỗi của đợt này.' });
  };

  const columns: ReadonlyArray<Column<DeliveryLogRow>> = [
    {
      id: 'recipient',
      header: 'Người nhận',
      cell: (r) => (
        <div className="min-w-0">
          <p className="font-semibold text-ink">{r.recipientName || r.email}</p>
          <p className="text-xs text-ink-2">{r.email}</p>
        </div>
      ),
      sortValue: (r) => r.recipientName || r.email,
    },
    {
      id: 'status',
      header: 'Trạng thái',
      // The Gmail error sits under its badge: one place to read what happened to this message.
      cell: (r) => (
        <div className="min-w-0 space-y-0.5">
          <StatusCell row={r} />
          {r.error && <p className="text-xs break-words text-danger-ink">{r.error}</p>}
        </div>
      ),
      sortValue: (r) => STATUS_ORDER[r.status],
      width: 'minmax(10rem, 1.2fr)',
    },
    { id: 'at', header: 'Thời gian', cell: (r) => <span className="text-sm tabular-nums text-ink-2">{formatVNTime(r.sentAt ?? r.updatedAt, { withDate: true })}</span>, sortValue: (r) => r.sentAt ?? r.updatedAt, hideOnMobile: true, width: '9.5rem' },
    { id: 'subject', header: 'Tiêu đề', cell: (r) => <span className="line-clamp-2 text-sm text-ink-2">{r.subject}</span>, hideOnMobile: true, width: 'minmax(12rem, 1.5fr)' },
    // The check column exists only while a row needs it.
    ...(data.canSend && unclear > 0
      ? [{
          id: 'check',
          header: 'Thao tác',
          align: 'right' as const,
          cell: (r: DeliveryLogRow) => (r.status === 'unknown' ? <Button variant="secondary" icon="check" onClick={() => void markNotSent(r)}>Xác nhận chưa gửi</Button> : null),
          width: '12rem',
        }]
      : []),
  ];

  const queued = data.rows.filter((r) => r.status === 'queued' || r.status === 'sending').length;
  const pick = (next: string) => {
    setStatus(next);
    setQ('');
  };

  return (
    <div className="space-y-4">
      <InvitationTabs eventId={data.event.id} active="log" />
      {data.rows.length > 0 && (
        <StatStrip
          compact
          label="Số liệu nhật ký gửi"
          items={[
            { id: 'all', label: 'Thư đã ghi nhận', value: data.rows.length, caption: queued > 0 ? `${queued} đang gửi` : `${data.campaigns.length} đợt gửi`, onClick: () => pick('all') },
            { id: 'sent', label: 'Đã gửi', value: sent, tone: 'emerald', onClick: () => pick('sent') },
            { id: 'error', label: 'Lỗi', value: failed, tone: failed > 0 ? 'rose' : undefined, onClick: () => pick('error') },
            { id: 'unknown', label: 'Không rõ đã gửi', value: unclear, tone: unclear > 0 ? 'amber' : undefined, caption: unclear > 0 ? 'Cần kiểm tra mục Đã gửi của Gmail' : undefined, onClick: () => pick('unknown') },
          ]}
        />
      )}
      {unclear > 0 && (
        <Alert tone="warning" title={`${unclear} thư không rõ đã gửi hay chưa`}>
          Mất kết nối khi chờ Gmail trả lời, nên các thư này không được gửi lại tự động. Mở mục Đã gửi của hòm thư gửi: nếu có thư, không cần làm gì; nếu không có, bấm Xác nhận chưa gửi rồi gửi lại.
        </Alert>
      )}
      {data.rows.length > 0 && (
        <>
          <FilterBar
            compact
            trailing={
              failedCampaign && data.canSend ? (
                <Button icon="refresh" href={`/events/${data.event.id}/invitations?retry=${failedCampaign}`}>Gửi lại thư lỗi</Button>
              ) : undefined
            }
            search={{ value: q, onChange: setQ, placeholder: 'Tìm theo người nhận, email, tiêu đề, lỗi...' }}
            filters={[
              { id: 'status', label: 'Trạng thái', value: status, options: STATUS_OPTIONS, onChange: setStatus },
              { id: 'campaign', label: 'Đợt gửi', value: campaign, options: [{ value: 'all', label: 'Tất cả đợt gửi' }, ...data.campaigns.map((c) => ({ value: c.id as string, label: c.label || 'Không có tiêu đề' }))], onChange: setCampaign },
            ]}
          />
          <p className="text-xs text-ink-muted">
            Mỗi dòng là kết quả Gmail trả về cho một người nhận. &quot;Đang gửi&quot; là thư chưa có kết quả; nếu không còn ai đang gửi, hãy kiểm tra mục Đã gửi của Gmail.
            {campaign === 'all' && failed > 0 && ' Chọn một đợt gửi để gửi lại các thư lỗi của đợt đó.'}
          </p>
        </>
      )}
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        rowTone={(r) => (r.status === 'error' ? 'rose' : r.status === 'unknown' ? 'amber' : null)}
        empty={
          data.rows.length === 0
            ? { icon: 'mail', title: 'Chưa có thư nào được gửi', text: 'Kết quả gửi sẽ hiện ở đây sau khi Gmail xác nhận từng thư.' }
            : { icon: 'search', title: 'Không có thư nào phù hợp bộ lọc.', text: 'Thử từ khóa khác hoặc chọn trạng thái khác.' }
        }
      />
    </div>
  );
}
