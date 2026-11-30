'use client';

// "Google Form" (m4c §1.12): status and "Đồng bộ ngay", configuration, column
// mapping, the responses waiting for a person, and every response. Answers
// come from the public and render only as React text (m4a B01, m4c B1).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import {
  Alert, Badge, Button, DataTable, Dialog, FilterBar, Form, FormField, Icon, RowMenu, SectionCard, Select, StatStrip, downloadXlsx, useDialogs, useToast, useZodForm, xlsxSheet,
  type Column, type RowMenuItem,
} from '@/components/ui';
import type { GuestId } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { fileDateStamp, formatVNTime } from '@/core/dates';
import { fileNameStem, matchesQuery } from '@/core/text';
import { RSVP, type Tone } from '@/core/vocab';
import { awaitsDecision, needsReview, type FormScreenData, type ResponseView } from '../domain/screen';
import { AnswerLabelsCard, ColumnMapCard, FormConfigCard } from './form-config';
import { FormQrDesignerCard } from './form-qr-designer';

const APPLY: Record<ResponseView['applyStatus'], { label: string; tone: Tone }> = {
  pending: { label: 'Chờ xử lý', tone: 'amber' },
  applied: { label: 'Đã cập nhật khách mời', tone: 'emerald' },
  stale: { label: 'Bỏ qua: cũ hơn thay đổi gần nhất', tone: 'slate' },
  no_answer: { label: 'Không có câu trả lời', tone: 'slate' },
  review: { label: 'Cần xem lại câu trả lời', tone: 'amber' },
  no_time: { label: 'Không đọc được thời gian', tone: 'amber' },
  dismissed: { label: 'Đã bỏ qua', tone: 'slate' },
};
const MATCH: Record<ResponseView['match'], string> = {
  email: 'Email', phone: 'SĐT', name: 'Họ tên và cơ quan', created: 'Khách đăng ký mới (đã nạp)', manual: 'Ghép thủ công', ambiguous: 'Trùng tên hoặc SĐT, cần xác nhận', none: 'Chưa khớp',
};

const rsvpLabel = (r: ResponseView) => (r.rsvp ? RSVP[r.rsvp].short : 'Chưa rõ');
const banquetLabel = (r: ResponseView) => (r.hasBanquet === null ? '' : r.hasBanquet ? 'Có' : 'Không');
const matchLabel = (r: ResponseView) => (r.matchedGuest ? `${r.matchedGuest.name} (${MATCH[r.match]})` : MATCH[r.match]);

function MatchDialog({ data, response, onClose }: { data: FormScreenData; response: ResponseView; onClose: () => void }) {
  const run = useCommand();
  const pool = response.candidates.length > 0 ? response.candidates : data.guests;
  const f = useZodForm(z.object({ guestId: z.string().min(1, 'Chọn khách mời') }), { defaultValues: { guestId: pool[0]?.id ?? '' } });
  const submit = async ({ guestId }: { guestId: string }) => {
    const done = await run('comms.resolveResponse', { eventId: data.event.id, id: response.id, version: response.version, action: { kind: 'match', guestId: guestId as GuestId } }, { success: 'Đã ghép phản hồi với khách mời' });
    if (done) onClose();
  };
  return (
    <Dialog open onClose={onClose} title="Ghép phản hồi với khách mời" subtitle={`${response.name || response.email || response.phone}${response.organization ? ` - ${response.organization}` : ''}`} icon="users">
      <Form form={f} onSubmit={submit} className="space-y-4">
        <FormField label={response.candidates.length > 0 ? 'Khách mời có thể trùng' : 'Khách mời'} name="guestId" required hint="Câu trả lời chỉ được áp dụng nếu mới hơn thay đổi RSVP gần nhất của khách.">
          <Select name="guestId" options={pool.map((g) => ({ value: g.id, label: `${g.name}${g.organization ? ` - ${g.organization}` : ''}` }))} />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button type="submit" icon="check">Ghép và áp dụng</Button>
        </div>
      </Form>
    </Dialog>
  );
}

/**
 * Answers the reader would not apply ("Tham dự ko đc", "Không tham dự buổi chiều"): each with the answer as typed, the
 * guest it matched and a person's decision, applied at the response's own time.
 */
function AnswersToDecide({ data, rows }: { data: FormScreenData; rows: ReadonlyArray<ResponseView> }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const decide = async (r: ResponseView, status: 'confirmed' | 'declined') => {
    const guest = r.matchedGuest?.name ?? r.name;
    if (status === 'declined') {
      const ok = await dialogs.confirm({
        title: `Ghi nhận ${guest} báo vắng?`,
        text: 'Khách mời chuyển sang Báo vắng và ghế đã xếp (nếu có) được giải phóng. Chỉ áp dụng nếu câu trả lời mới hơn thay đổi RSVP gần nhất của khách.',
        confirmLabel: 'Ghi nhận báo vắng',
        tone: 'danger',
      });
      if (!ok) return;
    }
    await run('comms.resolveResponse', { eventId: data.event.id, id: r.id, version: r.version, action: { kind: 'answer', status } }, { success: status === 'confirmed' ? 'Đã ghi nhận xác nhận tham dự' : 'Đã ghi nhận báo vắng' });
  };
  const dismiss = (r: ResponseView) => void run('comms.resolveResponse', { eventId: data.event.id, id: r.id, version: r.version, action: { kind: 'dismiss' } }, { success: 'Đã bỏ qua phản hồi' });
  return (
    <SectionCard title="Câu trả lời cần xem lại" subtitle="Câu trả lời không trùng khớp một lựa chọn của Form nên chưa cập nhật khách mời. Hãy đọc và quyết định." icon="alert-triangle">
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="min-w-0 space-y-2 py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="min-w-0 font-semibold text-ink break-words">{r.matchedGuest?.name ?? r.name}</p>
              <p className="text-xs text-ink-muted">{formatVNTime(r.respondedAt, { withDate: true })}</p>
            </div>
            <p className="text-xs text-ink-2 break-words">Người trả lời: {[r.name, r.organization, r.email].filter(Boolean).join(' · ')}</p>
            <p className="rounded bg-surface-2 px-3 py-2 text-sm text-ink whitespace-pre-wrap break-words"><bdi>{r.rsvpAnswer}</bdi></p>
            {data.canManage && (
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" icon="circle-check" onClick={() => void decide(r, 'confirmed')}>Xác nhận tham dự</Button>
                <Button variant="secondary" icon="circle-x" onClick={() => void decide(r, 'declined')}>Báo vắng</Button>
                <Button variant="ghost" icon="x" onClick={() => dismiss(r)}>Bỏ qua</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

export function FormPage({ data }: { data: FormScreenData }) {
  const run = useCommand();
  const toast = useToast();
  const dialogs = useDialogs();
  const [syncing, setSyncing] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [savingConfirmation, setSavingConfirmation] = useState(false);
  const [provisionError, setProvisionError] = useState<string | null>(null);
  const [matching, setMatching] = useState<ResponseView | null>(null);
  const [q, setQ] = useState('');
  const autoProvisionedRef = useRef<string | null>(null);
  const review = useMemo(() => data.responses.filter(needsReview), [data.responses]);
  const toDecide = useMemo(() => data.responses.filter(awaitsDecision), [data.responses]);
  const shown = data.responses.filter((r) => matchesQuery(q, r.name, r.email, r.organization, r.phone));
  const form = data.form;

  const triggerProvision = useCallback(async (force = false) => {
    setProvisionError(null);
    setProvisioning(true);
    try {
      const res = await run(
        'comms.provisionForm',
        { eventId: data.event.id, ...(force ? { force: true } : {}) },
        { undoable: false, success: force ? 'Đã tạo lại link đăng ký Google Form mới' : undefined },
      );
      if (!res) {
        setProvisionError('Không thể khởi tạo Google Form cho sự kiện.');
        return;
      }
      if (res.status === 'error') {
        setProvisionError(res.message);
        toast.error(res.message);
      } else if (res.status === 'created' && !force) {
        toast.success('Đã tự động khởi tạo link đăng ký đại biểu & Google Sheet liên kết!');
      }
    } finally {
      setProvisioning(false);
    }
  }, [data.event.id, run, toast]);

  useEffect(() => {
    if (form?.formUrl || !data.canManage || !data.provisionerConfigured) return;
    if (autoProvisionedRef.current === data.event.id) return;
    autoProvisionedRef.current = data.event.id;
    void Promise.resolve().then(() => triggerProvision(false));
  }, [data.event.id, data.canManage, data.provisionerConfigured, form?.formUrl, triggerProvision]);

  const recreateForm = async () => {
    const ok = await dialogs.confirm({
      title: 'Tạo lại Google Form & Google Sheet mới thay thế?',
      text: 'Biểu mẫu và trang tính hiện tại của sự kiện sẽ được thay bằng cặp mới. Dữ liệu phản hồi cũ trước đó vẫn nằm trên trang tính cũ.',
      confirmLabel: 'Tạo cặp mới thay thế',
      tone: 'danger',
    });
    if (ok) void triggerProvision(true);
  };

  const copyFormUrl = async () => {
    if (!form?.formUrl) return;
    try {
      await navigator.clipboard.writeText(form.formUrl);
      toast.success('Đã sao chép link đăng ký đại biểu!');
    } catch {
      toast.error('Trình duyệt không cho sao chép tự động.');
    }
  };

  const syncNow = async () => {
    setSyncing(true);
    const r = await run('comms.syncForm', { eventId: data.event.id });
    setSyncing(false);
    if (!r) return;
    if (r.status === 'error') return toast.error(r.message);
    const done = `Đồng bộ xong: ${r.fresh} phản hồi mới, cập nhật ${r.applied} khách mời, thêm ${r.created} khách mới, ${r.review} chờ xem lại.`;
    if (r.dateOrderUnclear) return toast.warning(`${done} Không xác định được ngày/tháng trong cột thời gian của Sheet (ngày trước hay tháng trước), nên các phản hồi được giữ lại để xem lại.`);
    toast.success(done);
  };

  const toggleConfirmationEmail = async (next: boolean) => {
    setSavingConfirmation(true);
    try {
      await run(
        'comms.saveForm',
        {
          eventId: data.event.id,
          version: form?.version ?? null,
          config: {
            formUrl: form?.formUrl ?? null,
            formEditUrl: form?.formEditUrl ?? null,
            sheetUrl: form?.sheetCsvUrl ?? null,
            autoSync: form?.autoSync ?? false,
            autoAddNewGuests: form?.autoAddNewGuests ?? true,
            sendConfirmationEmail: next,
          },
        },
        {
          success: next
            ? 'Đã bật gửi email xác nhận cho đại biểu sau khi đăng ký Google Form'
            : 'Đã tắt gửi email xác nhận sau khi đăng ký Google Form',
        },
      );
    } finally {
      setSavingConfirmation(false);
    }
  };

  const resolve = (r: ResponseView, kind: 'create' | 'dismiss' | 'reopen', success: string) =>
    void run('comms.resolveResponse', { eventId: data.event.id, id: r.id, version: r.version, action: { kind } }, { success });

  const menu = (r: ResponseView): RowMenuItem[] =>
    data.canManage
      ? r.applyStatus === 'dismissed'
        ? [{ id: 'reopen', label: 'Mở lại', icon: 'undo', onSelect: () => resolve(r, 'reopen', 'Đã mở lại phản hồi') }]
        : r.applyStatus === 'applied'
          ? []
          : [
              { id: 'match', label: 'Ghép với khách mời…', icon: 'users', onSelect: () => setMatching(r) },
              { id: 'create', label: 'Thêm làm khách mời mới', icon: 'plus', disabled: !r.name, onSelect: () => resolve(r, 'create', 'Đã thêm khách mời mới từ phản hồi') },
              { id: 'dismiss', label: 'Bỏ qua phản hồi này', icon: 'x', onSelect: () => resolve(r, 'dismiss', 'Đã bỏ qua phản hồi') },
            ]
      : [];

  const columns: ReadonlyArray<Column<ResponseView>> = [
    {
      id: 'who',
      header: 'Họ và tên',
      cell: (r) => (
        <div className="min-w-0">
          <p className="font-semibold text-ink">{r.name || '(không có tên)'}</p>
          <p className="text-xs text-ink-muted">{r.organization}</p>
          <p className="text-xs text-ink-2">{[r.email, r.phone].filter(Boolean).join(' · ')}</p>
          <p className="mt-1 md:hidden"><Badge tone={APPLY[r.applyStatus].tone}>{APPLY[r.applyStatus].label}</Badge></p>
        </div>
      ),
      sortValue: (r) => r.name,
    },
    { id: 'at', header: 'Thời gian', cell: (r) => formatVNTime(r.respondedAt, { withDate: true }), sortValue: (r) => r.respondedAt, hideOnMobile: true, width: '9rem' },
    { id: 'rsvp', header: 'Xác nhận RSVP', cell: (r) => <Badge tone={r.rsvp ? RSVP[r.rsvp].tone : 'slate'}>{rsvpLabel(r)}</Badge>, width: '8rem' },
    { id: 'banquet', header: 'Ăn tiệc', cell: banquetLabel, hideOnMobile: true, width: '5rem' },
    {
      id: 'match',
      header: 'Khớp khách mời',
      cell: (r) => (
        <div className="space-y-1">
          <p className="text-sm text-ink-2">{matchLabel(r)}</p>
          <Badge tone={APPLY[r.applyStatus].tone}>{APPLY[r.applyStatus].label}</Badge>
        </div>
      ),
      hideOnMobile: true,
    },
    { id: 'menu', header: '', width: '3.5rem', align: 'right', cell: (r) => (menu(r).length ? <RowMenu label={`Thao tác với phản hồi của ${r.name || r.email || 'khách'}`} items={menu(r)} /> : null) },
  ];

  const exportXlsx = () =>
    downloadXlsx(`Phan_hoi_Google_Form_${fileNameStem(data.event.name)}_${fileDateStamp()}.xlsx`, [
      xlsxSheet({
        name: 'Phản hồi',
        title: { lines: [`Phản hồi Google Form: ${data.event.name}`] },
        rows: data.responses,
        autoFilter: true,
        freezeHeader: true,
        columns: [
          { header: 'Thời gian', width: 20, value: (r) => formatVNTime(r.respondedAt, { withDate: true }) },
          { header: 'Họ và tên', width: 28, value: (r) => r.name },
          { header: 'Cơ quan / Đơn vị', width: 30, value: (r) => r.organization },
          { header: 'Chức vụ', width: 20, value: (r) => r.title },
          { header: 'Email', width: 28, value: (r) => r.email ?? '' },
          { header: 'Số điện thoại', width: 16, value: (r) => r.phone },
          { header: 'Xác nhận RSVP', width: 16, value: rsvpLabel },
          { header: 'Ăn tiệc', width: 10, value: banquetLabel },
          { header: 'Người đi thay', width: 24, value: (r) => r.substitute },
          { header: 'Ghi chú', width: 30, value: (r) => r.notes },
          { header: 'Khớp khách mời', width: 30, value: matchLabel },
          { header: 'Xử lý', width: 28, value: (r) => APPLY[r.applyStatus].label },
        ],
      }),
    ]);

  const status = !form ? { tone: 'slate' as Tone, label: 'Chưa thiết lập liên kết' } : form.sheetCsvUrl ? { tone: 'emerald' as Tone, label: 'Đã kết nối Sheet phản hồi' } : { tone: 'amber' as Tone, label: 'Chỉ có link Form (chưa gắn Sheet)' };
  const attending = data.responses.filter((r) => r.rsvp === 'confirmed' || r.rsvp === 'substituted').length;

  const waiting = review.length + toDecide.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span className="text-ink-2">{form?.lastSyncAt ? `Đồng bộ lần cuối: ${formatVNTime(form.lastSyncAt, { withDate: true })}` : 'Chưa đồng bộ lần nào'}</span>
        {form?.autoSync && (data.serverSync ? <Badge tone="blue" icon="clock">Tự động mỗi 5 phút</Badge> : <Badge tone="slate" icon="clock">Tự động: chưa hoạt động</Badge>)}
        {form?.sendConfirmationEmail && <Badge tone="emerald" icon="mail">Email xác nhận: Bật</Badge>}
        {data.canManage && (
          <span className="ml-auto">
            <Button icon="refresh" loading={syncing} disabled={!form?.sheetCsvUrl} onClick={() => void syncNow()}>Đồng bộ ngay</Button>
          </span>
        )}
      </div>
      {form?.lastSyncError && (
        <Alert tone="danger" title={`Không thể kết nối Google Sheet${form.lastAttemptAt ? ` (${formatVNTime(form.lastAttemptAt, { withDate: true })})` : ''}`}>{form.lastSyncError}</Alert>
      )}
      {/* Figures count answers on the Form, not guests: one guest can answer twice and a stranger can answer too. */}
      {data.responses.length > 0 && (
        <StatStrip
          compact
          label="Số liệu phản hồi Google Form"
          items={[
            { id: 'all', label: 'Phản hồi đã nhận', value: data.responses.length, caption: 'Lượt trả lời trên Form, không phải số khách' },
            { id: 'attending', label: 'Phản hồi tham dự', value: attending, tone: 'emerald' },
            { id: 'declined', label: 'Phản hồi báo vắng', value: data.responses.filter((r) => r.rsvp === 'declined').length },
            { id: 'banquet', label: 'Phản hồi dự tiệc', value: data.responses.filter((r) => r.hasBanquet === true).length },
            { id: 'review', label: 'Cần xem lại', value: waiting, tone: waiting > 0 ? 'amber' : undefined, caption: waiting > 0 ? 'Xem các mục bên dưới' : 'Không có phản hồi chờ xử lý' },
          ]}
        />
      )}
      <SectionCard
        title="Link đăng ký đại biểu (Google Form)"
        subtitle="Hệ thống tự động khởi tạo biểu mẫu đăng ký và trang tính tổng hợp đại biểu cho sự kiện"
        icon="file-text"
        actions={
          data.isAdmin && data.provisionerConfigured && form?.formUrl ? (
            <Button variant="ghost" icon="refresh" loading={provisioning} onClick={() => void recreateForm()}>
              Tạo lại Form &amp; Sheet mới
            </Button>
          ) : undefined
        }
      >
        <div className="space-y-4">
          {provisioning && (
            <Alert tone="info" title="Đang khởi tạo tự động">
              Đang tự động khởi tạo link đăng ký đại biểu và Google Sheet liên kết cho sự kiện…
            </Alert>
          )}
          {provisionError && (
            <Alert tone="danger" title="Không tạo được Google Form tự động">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{provisionError}</span>
                {data.canManage && (
                  <Button variant="secondary" icon="refresh" onClick={() => void triggerProvision(false)}>
                    Thử khởi tạo lại
                  </Button>
                )}
              </div>
            </Alert>
          )}
          {form?.formUrl ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-ink-muted">Link đăng ký gửi đại biểu (chèn qua biến &#123;link_google_form&#125;)</p>
                  <p className="truncate text-sm font-medium text-ink">{form.formUrl}</p>
                </div>
                <Button variant="secondary" icon="copy" onClick={() => void copyFormUrl()}>
                  Sao chép link
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {form.formEditUrl ? (
                  <Button variant="secondary" icon="pencil" href={form.formEditUrl} newTab>
                    Chỉnh sửa link đăng ký đại biểu
                  </Button>
                ) : (
                  <Button variant="secondary" icon="pencil" disabled>
                    Chỉnh sửa link đăng ký đại biểu
                  </Button>
                )}
                {form.sheetViewUrl ? (
                  <Button variant="secondary" icon="external-link" href={form.sheetViewUrl} newTab>
                    Xem đại biểu đã đăng ký qua link
                  </Button>
                ) : (
                  <Button variant="secondary" icon="external-link" disabled>
                    Xem đại biểu đã đăng ký qua link
                  </Button>
                )}
              </div>
              {!form.formEditUrl && (
                <p className="text-xs text-ink-muted">
                  Lưu ý: Biểu mẫu này được nhập thủ công từ trước nên chưa có đường dẫn chỉnh sửa tự động.
                </p>
              )}
            </div>
          ) : !provisioning && !data.provisionerConfigured ? (
            <Alert tone="info" title="Chưa kết nối dịch vụ tự động tạo Google Form">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {data.isAdmin
                    ? 'Quản trị viên cần dán Web App URL Google Apps Script 1 lần tại trang cấu hình hệ thống để mọi sự kiện tự động tạo link đăng ký.'
                    : 'Chưa có link đăng ký đại biểu tự động vì Quản trị viên chưa kết nối dịch vụ Google Apps Script cho hệ thống. Vui lòng liên hệ Quản trị viên.'}
                </span>
                {data.isAdmin && (
                  <Button variant="secondary" icon="settings" href="/admin/settings/integrations">
                    Cấu hình Apps Script
                  </Button>
                )}
              </div>
            </Alert>
          ) : !provisioning ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-surface-2 px-3 py-3 text-sm text-ink-2">
              <span>Sự kiện chưa có link đăng ký đại biểu.</span>
              {data.canManage && (
                <Button icon="plus" onClick={() => void triggerProvision(false)}>
                  Tạo link đăng ký đại biểu ngay
                </Button>
              )}
            </div>
          ) : null}
          <div className="rounded-control border border-line bg-surface-2 px-3 py-2.5">
            <label className="flex cursor-pointer items-start gap-2.5 select-none">
              <input
                type="checkbox"
                checked={form?.sendConfirmationEmail ?? false}
                disabled={!data.canManage || savingConfirmation || provisioning}
                onChange={(e) => void toggleConfirmationEmail(e.target.checked)}
                className="mt-0.5 size-4 rounded border-line-strong text-brand accent-brand focus:ring-2 focus:ring-brand/25"
              />
              <span className="space-y-0.5 text-sm">
                <span className="block font-medium text-ink">
                  Gửi email xác nhận cho đại biểu sau khi đăng ký Google Form thành công
                </span>
                <span className="block text-xs text-ink-muted">
                  Khi bật, mục Email trên biểu mẫu sẽ được yêu cầu nhập và đại biểu nhận ngay email xác nhận thông tin sự kiện sau khi bấm Gửi (qua Google Apps Script).
                </span>
              </span>
            </label>
          </div>
        </div>
      </SectionCard>
      <FormQrDesignerCard eventName={data.event.name} formUrl={form?.formUrl ?? null} />
      {toDecide.length > 0 && <AnswersToDecide data={data} rows={toDecide} />}
      {review.length > 0 && (
        <SectionCard title="Phản hồi cần xem lại" subtitle="Không khớp được khách mời nào, khớp nhiều khách, hoặc không đọc được thời gian" icon="alert-triangle">
          <DataTable rows={review} columns={columns} rowKey={(r) => r.id} empty={{ icon: 'check', title: 'Không có phản hồi chờ xem lại' }} />
        </SectionCard>
      )}
      <SectionCard
        title={`Phản hồi từ Form (${data.responses.length})`}
        icon="list-check"
      >
        <div className="space-y-3">
          {data.responses.length > 0 && (
            <FilterBar
              compact
              search={{ value: q, onChange: setQ, placeholder: 'Tìm theo tên, email, cơ quan...' }}
              trailing={<Button variant="secondary" icon="file-spreadsheet" onClick={() => void exportXlsx()}>Xuất Excel</Button>}
            />
          )}
          <DataTable
            rows={shown}
            columns={columns}
            rowKey={(r) => r.id}
            empty={{
              icon: 'list-check',
              title: 'Chưa có dữ liệu phản hồi nào',
              text: form?.sheetCsvUrl ? 'Hãy bấm "Đồng bộ ngay" để cập nhật danh sách đại biểu đăng ký từ Google Sheet.' : 'Khi có Google Sheet liên kết, bấm "Đồng bộ ngay" để lấy phản hồi.',
            }}
          />
        </div>
      </SectionCard>
      {data.isAdmin && (
        <div className="space-y-4 border-t border-line pt-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <Icon name="shield" size={14} />
            <span>Phân hệ quản trị (Admin)</span>
          </div>
          <FormConfigCard key={form?.version ?? 0} eventId={data.event.id} form={form} canManage={data.canManage} serverSync={data.serverSync} />
          {form && form.sheetHeaders.length > 0 && <ColumnMapCard key={`map-${form.version}`} eventId={data.event.id} form={form} canManage={data.canManage} />}
          {form && <AnswerLabelsCard key={`labels-${form.version}-${toDecide.length}`} eventId={data.event.id} form={form} waiting={toDecide} canManage={data.canManage} />}
        </div>
      )}
      {matching && <MatchDialog data={data} response={matching} onClose={() => setMatching(null)} />}
    </div>
  );
}
