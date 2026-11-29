'use client';

import { useMemo, useState } from 'react';
import { Badge, Button, PrintLink, RichHtml, SectionCard, cn, useToast } from '@/components/ui';
import { useSettings } from '@/core/auth';
import type { HHmm, Instant, SanitizedHtml, TemplateId, Version } from '@/core/brand';
import { todayVN } from '@/core/dates';
import type { SceEvent } from '@/features/progress';
import { BUILTIN_TEMPLATES, downloadTemplateWord, renderTemplate, templateHref, templatePrintHref, type BuiltinTemplate, type DocumentTemplate } from '@/features/templates';
import type { ScreenEvent } from '../domain/screen';

const OFFICIAL_INVITE_IDS = new Set([
  'form_giaymoi_ubnd',
  'form_congvan_ubnd',
  'form_giaymoi_sce',
  'form_congvan_phoihop',
  'form_thu_camon',
]);

const LEVEL_LABELS: Readonly<Record<BuiltinTemplate['level'], string>> = {
  cap_ubnd: 'Cấp UBND TP',
  cap_stc: 'Cấp Sở Tài chính',
  cap_trungtam: 'Cấp Trung tâm (SCE)',
};

function toDocumentTemplate(b: BuiltinTemplate): DocumentTemplate {
  return {
    id: b.id as TemplateId,
    level: b.level,
    code: b.code,
    title: b.title,
    kind: b.kind,
    description: b.description,
    content: b.content as SanitizedHtml,
    origin: 'builtin',
    updatedAt: null,
    version: null,
  };
}

function toMergeEvent(e: ScreenEvent): SceEvent {
  return {
    id: e.id,
    name: e.name,
    type: 'hoi_nghi',
    eventDate: e.eventDate,
    eventTime: (e.eventTime ?? '08:30') as HHmm,
    location: e.location,
    department: e.department ?? 'Phòng Xúc tiến đầu tư',
    supportingDepartments: [],
    leadPerson: e.leadPerson ?? '',
    budget: e.budget ?? null,
    targetGuests: e.targetGuests,
    note: '',
    status: 'preparing',
    members: [],
    version: 1 as Version,
    createdAt: '' as Instant,
    createdBy: null,
    updatedAt: '' as Instant,
    deletedAt: null,
  };
}

export function OfficialInviteTab({ event }: { event: ScreenEvent }) {
  const settings = useSettings();
  const toast = useToast();
  const templates = useMemo(() => {
    const picked = BUILTIN_TEMPLATES.filter(
      (t) => OFFICIAL_INVITE_IDS.has(t.id) || /giấy mời|công văn|thư cảm ơn/i.test(t.title),
    );
    return (picked.length > 0 ? picked : BUILTIN_TEMPLATES).map(toDocumentTemplate);
  }, []);

  const [selectedId, setSelectedId] = useState<string>(() => templates[0]?.id ?? '');
  const selected = templates.find((t) => t.id === selectedId) ?? templates[0];
  const mergeEvent = useMemo(() => toMergeEvent(event), [event]);
  const today = useMemo(() => todayVN(), []);
  const renderedHtml = useMemo(
    () => (selected ? renderTemplate(selected, { event: mergeEvent, settings, today }) : ('' as SanitizedHtml)),
    [mergeEvent, selected, settings, today],
  );

  if (!selected) return null;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-12">
      <div className="lg:col-span-5">
        <SectionCard
          title="Mẫu công văn & giấy mời có sẵn"
          subtitle="Chọn mẫu văn bản hành chính đã điền sẵn thông tin sự kiện"
          icon="file-signature"
        >
          <ul className="divide-y divide-line">
            {templates.map((t) => {
              const active = t.id === selected.id;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    aria-current={active ? 'true' : undefined}
                    className={cn(
                      'w-full space-y-1 rounded-control px-3 py-2.5 text-left transition-colors',
                      active ? 'bg-selected' : 'hover:bg-surface-2',
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="slate">{LEVEL_LABELS[t.level]}</Badge>
                      {t.code && <span className="font-mono text-xs text-ink-muted">{t.code}</span>}
                    </div>
                    <p className="text-sm font-medium text-ink">{t.title}</p>
                    <p className="text-xs text-ink-muted">{t.description}</p>
                  </button>
                </li>
              );
            })}
          </ul>
        </SectionCard>
      </div>

      <div className="lg:col-span-7">
        <SectionCard
          title={selected.title}
          subtitle="Bản xem trước tự động điền thông tin sự kiện"
          icon="file-text"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                icon="download"
                onClick={() => {
                  downloadTemplateWord(selected, renderedHtml);
                  toast.success(`Đã xuất file Word: ${selected.title}`);
                }}
              >
                Tải Word (.doc)
              </Button>
              <PrintLink href={templatePrintHref(selected.id, event.id)} label="In / PDF" />
              <Button variant="ghost" icon="external-link" href={templateHref(selected.id, event.id)}>
                Mở trong Kho biểu mẫu
              </Button>
            </div>
          }
        >
          <div className="max-h-144 overflow-y-auto rounded-control border border-line bg-paper p-6 text-paper-ink shadow-card">
            <RichHtml html={renderedHtml} />
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
