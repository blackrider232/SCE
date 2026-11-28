'use client';

// "Báo cáo UBND TP & Sở Tài chính" (m6 §1.4): the three templates as one
// list in the order they are sent; each row opens its own template, for this
// event, in the templates feature (BUG-18/20). No report is rendered here
// with the daily report's countdown.

import { Button, DataTable, type Column } from '@/components/ui';
import { resolveTemplateKey, templateHref, templatePrintHref } from '@/features/templates';
import type { ReportsScreenData } from '../domain/screen';

interface OfficialDoc {
  key: string;
  when: string;
  title: string;
  text: string;
}

const OFFICIAL: ReadonlyArray<OfficialDoc> = [
  {
    key: 'form_kh_ubnd', when: 'Trước sự kiện', title: 'Báo cáo kế hoạch chuẩn bị và tiến độ triển khai',
    text: 'Báo cáo Lãnh đạo UBND Thành phố về công tác mời đại biểu, thuê địa điểm, kịch bản chương trình và phương án an ninh.',
  },
  {
    key: 'form_baocao_ubnd_ketqua', when: 'Ngay sau sự kiện', title: 'Báo cáo nhanh kết quả tổ chức sự kiện',
    text: 'Gửi trong ngày: số đại biểu thực tế có mặt, lãnh đạo tham dự, các thỏa thuận ký kết, tình hình an ninh trật tự.',
  },
  {
    key: 'form_baocao_stc_quyettoan', when: 'Sau sự kiện 3 ngày', title: 'Báo cáo tổng kết và đánh giá hiệu quả xúc tiến',
    text: 'Đánh giá chỉ số kết quả, hiệu quả kết nối giao thương, phản hồi của doanh nghiệp và hồ sơ nghiệm thu, quyết toán kinh phí.',
  },
];

export function OfficialTab({ data }: { data: ReportsScreenData }) {
  const eventId = data.event.id;
  const columns: Column<OfficialDoc>[] = [
    {
      id: 'title', header: 'Văn bản',
      cell: (o) => (
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium break-words text-ink">{o.title}</p>
          <p className="text-xs break-words text-ink-muted">{o.text}</p>
          <p className="text-xs text-ink-2 md:hidden">Thời điểm gửi: {o.when}</p>
        </div>
      ),
    },
    { id: 'when', header: 'Thời điểm gửi', width: '10rem', hideOnMobile: true, cell: (o) => <span className="text-sm text-ink-2">{o.when}</span> },
    {
      id: 'action', header: 'Thao tác', align: 'right', width: '15rem',
      cell: (o) => {
        const id = resolveTemplateKey(o.key);
        return id ? (
          <div className="flex flex-wrap justify-end gap-1">
            <Button variant="secondary" icon="pencil" href={templateHref(id, eventId)}>Mở soạn thảo</Button>
            <Button variant="ghost" icon="printer" href={templatePrintHref(id, eventId)} newTab>In</Button>
          </div>
        ) : (
          <span className="text-sm italic text-ink-muted">Chưa gắn biểu mẫu</span>
        );
      },
    },
  ];
  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-2">Soạn và in theo thể thức Nghị định số 30/2020/NĐ-CP; biểu mẫu điền sẵn thông tin của sự kiện này.</p>
      <DataTable rows={OFFICIAL} columns={columns} rowKey={(o) => o.key} empty={{ icon: 'file-text', title: 'Chưa có mẫu báo cáo' }} />
    </div>
  );
}
