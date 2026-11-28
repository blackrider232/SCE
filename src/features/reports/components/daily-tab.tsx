'use client';

// "Báo cáo hằng ngày" (m6 §1.3): one state line (the T-n milestone from the
// event date and the holiday calendar, BUG-03/04, and whether today's report
// is out), issuing today's report as a frozen snapshot (BUG-12), and the
// issued reports, each printed or exported from its own snapshot (BUG-13/15).

import Link from 'next/link';
import { Alert, Badge, Button, DataTable, Form, FormField, PrintLink, RowMenu, SectionCard, Textarea, TextInput, downloadWordHtml, useAppContext, useDialogs, useSettings, useZodForm, type Column } from '@/components/ui';
import { newId } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { formatVNDate, formatVNTime } from '@/core/dates';
import { orgIdentity } from '@/core/settings';
import { decodeFigures, milestoneLabel } from '../domain/figures';
import { dailyReportDocument, snapshotMilestone, type IssuedReport } from '../domain/report';
import { issueFields, type IssueDraft } from '../domain/schemas';
import type { ReportsScreenData } from '../domain/screen';
import { dailyReportFileName, dailyReportWordBody } from '../domain/word';
import { ListSection } from './list-section';
import { reportsHref, stateText } from './reports-screen';

export const printHref = (eventId: string, reportId?: string) => `/events/${eventId}/reports/print${reportId ? `?report=${reportId}` : ''}`;

export function useWordExport() {
  const settings = useSettings();
  return (r: IssuedReport) => {
    const doc = dailyReportDocument(r, orgIdentity(settings));
    downloadWordHtml({ fileName: dailyReportFileName(r.eventName, r.reportDate), title: `${doc.title} ${doc.subject}`, body: dailyReportWordBody(doc, orgIdentity(settings)) });
  };
}

/** 'TRƯỞNG PHÒNG XÚC TIẾN ĐẦU TƯ' as it reads in a sentence: 'Trưởng phòng xúc tiến đầu tư'. */
const sentenceCase = (s: string) => {
  const lower = s.toLocaleLowerCase('vi');
  return lower.charAt(0).toLocaleUpperCase('vi') + lower.slice(1);
};

/**
 * Where the event stands, said once: the milestone, then whether today's report is out. Colour only when
 * someone has to act (inside the window, nothing issued yet); every other state is plain text.
 */
function StateLine({ data }: { data: ReportsScreenData }) {
  const { state, issuedToday, event } = data;
  const settings = useSettings();
  const opening = `ngày khai mạc ${formatVNDate(event.eventDate)}`;
  const where =
    state.kind === 'event_day' ? `Hôm nay là ${opening}`
      : state.kind === 'past' ? `Sự kiện đã diễn ra (${stateText(state).toLocaleLowerCase('vi')})`
        : `${stateText(state)} đến ${opening}`;
  const today =
    issuedToday ? { text: `Đã phát hành báo cáo hôm nay lúc ${formatVNTime(issuedToday.issuedAt)}`, tone: 'emerald' as const }
      : state.kind === 'active' ? { text: 'Chưa phát hành báo cáo hôm nay', tone: 'amber' as const }
        : null;
  const note =
    state.kind === 'active' ? 'Tổ thư ký sự kiện phát hành báo cáo trước 16h30 để gửi Lãnh đạo Trung tâm và UBND Thành phố.'
      : state.kind === 'not_yet' ? `Báo cáo hằng ngày bắt đầu từ ${settings.dailyReportThresholdDays} ngày làm việc trước sự kiện.`
        : null;
  return (
    <div className="space-y-1">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-semibold tabular-nums text-ink">Mốc {milestoneLabel(state)}</span>
        <span className="text-ink-2">{where}</span>
        {today && <Badge tone={today.tone}>{today.text}</Badge>}
      </p>
      {note && <p className="text-xs text-ink-muted">{note}</p>}
      {(state.kind === 'event_day' || state.kind === 'past') && (
        <p className="text-xs text-ink-muted">
          Báo cáo nhanh và báo cáo tổng kết gửi theo mẫu ở mục{' '}
          <Link href={reportsHref(event.id, 'official')} className="font-medium text-link underline-offset-2 hover:underline">Báo cáo UBND TP & Sở Tài chính</Link>.
        </p>
      )}
    </div>
  );
}

function IssueForm({ data }: { data: ReportsScreenData }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const { profile } = useAppContext();
  const form = useZodForm(issueFields, {
    defaultValues: { keyHighlight: '', blockers: '', signatory: profile.role === 'dept_leader' ? profile.fullname : '', documentNumber: '' },
  });
  const submit = async (draft: IssueDraft) => {
    const ok = await dialogs.confirm({
      title: `Phát hành báo cáo ngày ${formatVNDate(data.today)}?`,
      text: 'Số liệu được chốt tại thời điểm phát hành và không sửa được sau đó. Mỗi ngày chỉ phát hành một báo cáo.',
      confirmLabel: 'Phát hành',
    });
    if (!ok) return;
    const done = await run('reports.issueDailyReport', { eventId: data.event.id, id: newId<'DailyReport'>(), draft }, { success: `Đã phát hành báo cáo ngày ${formatVNDate(data.today)}` });
    if (done) form.reset();
  };
  return (
    <Form form={form} onSubmit={submit} className="grid gap-4">
      <FormField label="Tình hình triển khai nổi bật trong ngày" name="keyHighlight" required hint="Số liệu tiến độ, khách mời, gian hàng và gói thầu do hệ thống tự tổng hợp, không cần nhập lại.">
        <Textarea name="keyHighlight" rows={4} placeholder="Ví dụ: Đã thống nhất kịch bản chương trình với Ban Tổ chức." />
      </FormField>
      <FormField label="Khó khăn, vướng mắc và kiến nghị" name="blockers">
        <Textarea name="blockers" rows={3} placeholder="Để trống nếu không có" />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Người ký (họ và tên)" name="signatory" required hint={`Ký với chức danh: ${sentenceCase(data.signatoryTitle)}.`}>
          <TextInput name="signatory" placeholder="Ví dụ: Nguyễn Văn An" autoComplete="name" />
        </FormField>
        <FormField label="Số văn bản" name="documentNumber" hint="Ví dụ: 12/BC-SCE. Để trống thì bản in để chỗ trống.">
          <TextInput name="documentNumber" />
        </FormField>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <PrintLink href={printHref(data.event.id)} label="Xem bản in trước" />
        <Button type="submit" icon="file-signature" loading={form.formState.isSubmitting}>Phát hành báo cáo</Button>
      </div>
    </Form>
  );
}

function TodayCard({ data }: { data: ReportsScreenData }) {
  const toWord = useWordExport();
  const { issuedToday, can, figures } = data;
  const day = formatVNDate(data.today);
  const subtitle = 'Theo thể thức Nghị định số 30/2020/NĐ-CP, gửi Lãnh đạo Trung tâm và UBND Thành phố';
  if (issuedToday) {
    return (
      <SectionCard
        title={`Báo cáo ngày ${day} đã phát hành`}
        subtitle={subtitle}
        icon="file-signature"
        actions={
          <>
            <PrintLink href={printHref(data.event.id, issuedToday.id)} label="Xem bản in A4" />
            <Button variant="secondary" icon="download" onClick={() => toWord(issuedToday)}>Tải Word (.doc)</Button>
          </>
        }
      >
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-ink-muted">Người ký</dt><dd className="break-words text-ink">{issuedToday.signatory}</dd></div>
          <div><dt className="text-xs text-ink-muted">Phát hành lúc</dt><dd className="tabular-nums text-ink">{formatVNTime(issuedToday.issuedAt)}</dd></div>
          <div><dt className="text-xs text-ink-muted">Tiến độ tại thời điểm phát hành</dt><dd className="tabular-nums text-ink">{issuedToday.progressPercent}%</dd></div>
        </dl>
      </SectionCard>
    );
  }
  return (
    <SectionCard title={`Phát hành báo cáo ngày ${day}`} subtitle={subtitle} icon="file-signature">
      {figures === null ? (
        <Alert tone="warning" title="Số liệu tổng hợp chưa sẵn sàng">
          Chưa đọc được số liệu của phân hệ {data.missing.join(', ')}, nên chưa phát hành được báo cáo.
        </Alert>
      ) : can.issue ? (
        <IssueForm data={data} />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-2">Chỉ Trưởng phòng chủ trì sự kiện trở lên phát hành báo cáo. Bạn có thể xem bản in trước với số liệu hiện tại.</p>
          <PrintLink href={printHref(data.event.id)} label="Xem bản in trước" />
        </div>
      )}
    </SectionCard>
  );
}

export function DailyTab({ data }: { data: ReportsScreenData }) {
  const toWord = useWordExport();

  const columns: Column<IssuedReport>[] = [
    {
      id: 'date', header: 'Ngày báo cáo', sortValue: (r) => r.reportDate,
      cell: (r) => (
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium tabular-nums text-ink">{formatVNDate(r.reportDate)} <span className="font-normal text-ink-muted">({snapshotMilestone(r)})</span></p>
          <p className="text-xs tabular-nums text-ink-muted">Phát hành lúc {formatVNTime(r.issuedAt)}</p>
          <p className="text-sm break-words text-ink-2 md:hidden">{r.keyHighlight}</p>
        </div>
      ),
    },
    {
      id: 'text', header: 'Tình hình nổi bật và kiến nghị', hideOnMobile: true,
      cell: (r) => (
        <div className="min-w-0 space-y-1">
          <p className="line-clamp-3 text-sm break-words text-ink">{r.keyHighlight}</p>
          {r.blockers && <p className="line-clamp-2 text-sm break-words text-ink-2">Kiến nghị: {r.blockers}</p>}
        </div>
      ),
    },
    { id: 'progress', header: 'Tiến độ', align: 'right', hideOnMobile: true, sortValue: (r) => r.progressPercent, cell: (r) => <span className="text-sm tabular-nums text-ink">{r.progressPercent}%</span> },
    {
      id: 'guests', header: 'Thư mời / định mức', hideOnMobile: true, align: 'right',
      cell: (r) => {
        const f = decodeFigures(r.figures);
        return <span className="text-sm tabular-nums text-ink-2">{f.guestsInvited}/{f.guestQuota}</span>;
      },
    },
    { id: 'signer', header: 'Người ký', hideOnMobile: true, cell: (r) => <span className="text-sm break-words text-ink-2">{r.signatory}</span> },
    {
      id: 'action', header: 'Thao tác', align: 'right',
      cell: (r) => (
        <RowMenu label={`Thao tác với báo cáo ngày ${formatVNDate(r.reportDate)}`} items={[
          { id: 'print', label: 'Xem bản in A4', icon: 'printer', href: printHref(data.event.id, r.id) },
          { id: 'word', label: 'Tải Word (.doc)', icon: 'download', onSelect: () => toWord(r) },
        ]} />
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <StateLine data={data} />
      <TodayCard data={data} />
      <ListSection title="Báo cáo đã phát hành" count={data.reports.length}>
        <DataTable
          rows={data.reports}
          columns={columns}
          rowKey={(r) => r.id}
          empty={{ icon: 'file-text', title: 'Chưa phát hành báo cáo hằng ngày nào', text: 'Báo cáo phát hành sẽ được lưu tại đây cùng số liệu tại thời điểm phát hành.' }}
        />
      </ListSection>
    </div>
  );
}
