'use client';

import { useState } from 'react';
import { Alert, Button, Dialog, SectionCard, useToast } from '@/components/ui';
import { useSettings } from '@/core/auth';
import type { EventId, HHmm, IsoDate, SafeUrl } from '@/core/brand';
import { useCommand } from '@/core/commands';
import { formatVNDate } from '@/core/dates';
import { usePref } from '@/core/prefs';
import type { FormView } from '../domain/screen';

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  var expected = PropertiesService.getScriptProperties().getProperty('SCE_PROVISION_SECRET') || '';
  if (expected && payload.secret !== expected) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Sai secret' })).setMimeType(ContentService.MimeType.JSON);
  }
  var eventName = String(payload.eventName || 'Sự kiện SCE').trim();
  var form = FormApp.create('Đăng ký tham dự - ' + eventName);
  form.setTitle('Đăng ký tham dự: ' + eventName);
  form.setDescription('Thời gian: ' + (payload.eventTime || '') + ' ' + (payload.eventDate || '') + '\\nĐịa điểm: ' + (payload.location || '') + '\\nĐơn vị: ' + (payload.orgName || ''));
  form.addTextItem().setTitle('Họ và tên').setRequired(true);
  form.addTextItem().setTitle('Chức danh / Chức vụ');
  form.addTextItem().setTitle('Cơ quan / Đơn vị').setRequired(true);
  form.addTextItem().setTitle('Email');
  form.addTextItem().setTitle('Số điện thoại');
  var rsvp = form.addMultipleChoiceItem().setTitle('Xác nhận tham dự').setRequired(true);
  rsvp.setChoices([rsvp.createChoice('Tham dự'), rsvp.createChoice('Cử người đi thay'), rsvp.createChoice('Không tham dự')]);
  form.addTextItem().setTitle('Họ tên & chức vụ người đi thay (nếu cử người đi thay)');
  var banquet = form.addMultipleChoiceItem().setTitle('Đăng ký dự tiệc chiêu đãi');
  banquet.setChoices([banquet.createChoice('Có'), banquet.createChoice('Không')]);
  form.addParagraphTextItem().setTitle('Ghi chú / Yêu cầu đón tiếp');

  var ss = SpreadsheetApp.create('Phản hồi RSVP - ' + eventName);
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  DriveApp.getFileById(ss.getId()).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return ContentService.createTextOutput(JSON.stringify({
    ok: true,
    formUrl: form.getPublishedUrl(),
    formEditUrl: form.getEditUrl(),
    sheetUrl: ss.getUrl(),
  })).setMimeType(ContentService.MimeType.JSON);
}`;

export function FormAutoCreateCard({
  event,
  form,
  canManage,
}: {
  event: { id: EventId; name: string; eventDate: IsoDate; eventTime: HHmm | null; location: string };
  form: FormView | null;
  canManage: boolean;
}) {
  const run = useCommand();
  const toast = useToast();
  const settings = useSettings();
  const [webAppUrl, setWebAppUrl] = usePref<string>('sce_apps_script_url', '');
  const [secret, setSecret] = usePref<string>('sce_apps_script_secret', '');
  const [showConfig, setShowConfig] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editUrl, setEditUrl] = useState<string | null>(null);

  const createNow = async () => {
    const url = webAppUrl.trim();
    if (!url.startsWith('https://script.google.com/')) {
      toast.warning('Vui lòng dán đúng đường dẫn Web App Google Apps Script (bắt đầu bằng https://script.google.com/).');
      setShowConfig(true);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          secret: secret.trim(),
          eventName: event.name,
          eventDate: formatVNDate(event.eventDate),
          eventTime: event.eventTime ?? '',
          location: event.location,
          orgName: settings.agencyName,
        }),
      });
      const result = (await res.json()) as { ok?: boolean; formUrl?: string; formEditUrl?: string; sheetUrl?: string; error?: string };
      if (!res.ok || !result.ok || !result.formUrl || !result.sheetUrl) {
        toast.error(result.error || 'Apps Script không tạo được Form & Sheet. Kiểm tra lại cấu hình triển khai.');
        return;
      }
      const saved = await run(
        'comms.saveForm',
        {
          eventId: event.id,
          version: form?.version ?? null,
          config: {
            formUrl: result.formUrl as SafeUrl,
            sheetUrl: result.sheetUrl as SafeUrl,
            autoSync: form?.autoSync ?? false,
            autoAddNewGuests: form?.autoAddNewGuests ?? true,
          },
        },
        { success: 'Đã tự động tạo và gắn Google Form + Google Sheet cho sự kiện!' },
      );
      if (saved && result.formEditUrl) setEditUrl(result.formEditUrl);
    } catch (err) {
      toast.error(err instanceof Error ? `Lỗi kết nối Apps Script: ${err.message}` : 'Không gọi được Google Apps Script.');
    } finally {
      setBusy(false);
    }
  };

  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET);
      toast.success('Đã sao chép mã Google Apps Script!');
    } catch {
      toast.error('Trình duyệt không cho phép sao chép tự động.');
    }
  };

  if (!canManage) return null;

  const configExpanded = showConfig || !webAppUrl.trim();
  return (
    <SectionCard
      title="Tự động tạo Google Form & Google Sheets"
      subtitle="Khởi tạo nhanh Google Form chuẩn RSVP + Google Sheet liên kết sẵn và bật quyền đọc đồng bộ cho sự kiện này"
      icon="plus"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" icon="file-text" onClick={() => setGuideOpen(true)}>
            Xem mã Apps Script &amp; hướng dẫn
          </Button>
          <Button variant="secondary" icon="settings" onClick={() => setShowConfig((v) => !v)}>
            {configExpanded ? 'Ẩn cấu hình Script' : 'Cấu hình Script'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {configExpanded && (
          <div className="grid gap-3 rounded-control border border-line bg-surface-2 p-3 sm:grid-cols-12">
            <div className="space-y-1 sm:col-span-8">
              <label htmlFor="sce-apps-script-url" className="block text-xs font-medium text-ink">
                URL Web App Google Apps Script của đơn vị
              </label>
              <input
                id="sce-apps-script-url"
                type="url"
                value={webAppUrl}
                onChange={(e) => setWebAppUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="h-9 w-full rounded-control border border-control-border bg-surface px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-line"
              />
            </div>
            <div className="space-y-1 sm:col-span-4">
              <label htmlFor="sce-apps-script-secret" className="block text-xs font-medium text-ink">
                Mã bảo mật (nếu có)
              </label>
              <input
                id="sce-apps-script-secret"
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="SCE_PROVISION_SECRET"
                className="h-9 w-full rounded-control border border-control-border bg-surface px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-line"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            icon="plus"
            loading={busy}
            disabled={!webAppUrl.trim()}
            onClick={() => void createNow()}
          >
            {form?.formUrl ? 'Tạo cặp Form & Sheet mới thay thế' : 'Tự động tạo Form & Sheet cho sự kiện'}
          </Button>
          {editUrl && (
            <Button variant="secondary" icon="external-link" href={editUrl} newTab>
              Mở trang chỉnh sửa Form vừa tạo
            </Button>
          )}
          <span className="text-xs text-ink-muted">
            {webAppUrl.trim()
              ? 'Đã cấu hình Script. Sau khi bấm tạo, link Form, Sheet và mã QR sẽ tự động cập nhật.'
              : 'Dán URL Web App Apps Script (chỉ cần làm 1 lần cho trình duyệt) để kích hoạt tạo tự động.'}
          </span>
        </div>
      </div>

      {guideOpen && (
        <Dialog
          open
          onClose={() => setGuideOpen(false)}
          size="3xl"
          icon="file-text"
          title="Hướng dẫn cài đặt Google Apps Script tạo Form & Sheet tự động"
          subtitle="Chỉ cần thiết lập 1 lần trên tài khoản Google Drive của đơn vị (hoặc tệp scripts/google-apps-script/sce-rsvp-provisioner.gs)"
          footer={<Button variant="secondary" onClick={() => setGuideOpen(false)}>Đóng</Button>}
        >
          <div className="space-y-4 text-sm text-ink-2">
            <Alert tone="info" title="Vì sao dùng Google Apps Script?">
              Google Forms API v1 chỉ cho phép đọc (không cho gắn) <code>linkedSheetId</code>, nên cần Google Apps Script để tự động tạo đồng thời Form + Sheet, liên kết đích phản hồi và mở quyền xem CSV cho phần mềm SCE.
            </Alert>
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>Mở <strong>script.google.com</strong> bằng tài khoản Google Drive chung và bấm <strong>New project</strong>.</li>
              <li>Xóa nội dung mặc định và dán đoạn mã bên dưới vào (hoặc lấy file <code>scripts/google-apps-script/sce-rsvp-provisioner.gs</code> trong repo).</li>
              <li>Bấm <strong>Deploy → New deployment → Web app</strong>; chọn <em>Execute as: Me</em> và <em>Who has access: Anyone</em>.</li>
              <li>Cấp quyền Forms, Sheets và Drive khi Google hỏi, sau đó sao chép URL dạng <code>https://script.google.com/macros/s/.../exec</code> dán vào ô cấu hình trên SCE.</li>
            </ol>
            <div className="flex justify-end">
              <Button variant="secondary" icon="copy" onClick={() => void copyScript()}>Sao chép mã Apps Script</Button>
            </div>
            <pre className="max-h-72 overflow-auto rounded-control border border-line bg-surface-2 p-3 font-mono text-xs text-ink">
              {APPS_SCRIPT_SNIPPET}
            </pre>
          </div>
        </Dialog>
      )}
    </SectionCard>
  );
}
