'use client';

// System-wide Google Apps Script auto-provisioner config (/admin/settings/integrations).
// Admin configures this once for the entire unit so events automatically create linked
// Google Forms + Google Sheets without event staff touching Apps Script.

import { useState } from 'react';
import { Alert, Button, Dialog, Form, FormField, SectionCard, TextInput, useToast, useZodForm } from '@/components/ui';
import { useCommand } from '@/core/commands';
import { formProvisionerSchema, type FormProvisionerDraft } from '../domain/schemas';
import type { FormProvisionerScreenData } from '../domain/screen';

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var expected = PropertiesService.getScriptProperties().getProperty('SCE_PROVISION_SECRET') || '';
    if (expected && payload.secret !== expected) {
      return jsonOut({ ok: false, error: 'Sai mã bảo mật Apps Script.' });
    }
    var eventName = String(payload.eventName || 'Sự kiện SCE').trim();
    var form = FormApp.create('Đăng ký tham dự - ' + eventName);
    form.setTitle('Đăng ký tham dự: ' + eventName);
    form.setDescription(
      'Thời gian: ' + (payload.eventTime ? payload.eventTime + ', ' : '') + (payload.eventDate || '') +
      '\\nĐịa điểm: ' + (payload.location || '') +
      '\\nĐơn vị tổ chức: ' + (payload.orgName || '')
    );
    form.addTextItem().setTitle('Họ và tên').setRequired(true);
    form.addTextItem().setTitle('Chức danh / Chức vụ');
    form.addTextItem().setTitle('Cơ quan / Đơn vị').setRequired(true);
    form.addTextItem().setTitle('Email');
    form.addTextItem().setTitle('Số điện thoại');
    var rsvp = form.addMultipleChoiceItem().setTitle('Xác nhận tham dự').setRequired(true);
    rsvp.setChoices([
      rsvp.createChoice('Tham dự'),
      rsvp.createChoice('Cử người đi thay'),
      rsvp.createChoice('Không tham dự')
    ]);
    form.addTextItem().setTitle('Họ tên & chức vụ người đi thay (nếu cử người đi thay)');
    var banquet = form.addMultipleChoiceItem().setTitle('Đăng ký dự tiệc chiêu đãi');
    banquet.setChoices([banquet.createChoice('Có'), banquet.createChoice('Không')]);
    form.addParagraphTextItem().setTitle('Ghi chú / Yêu cầu đón tiếp');

    var ss = SpreadsheetApp.create('Phản hồi RSVP - ' + eventName);
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());

    DriveApp.getFileById(form.getId()).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.EDIT);
    if (payload.editorEmail) {
      try { form.addEditor(String(payload.editorEmail).trim()); } catch (ignore) {}
    }
    DriveApp.getFileById(ss.getId()).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    return jsonOut({
      ok: true,
      formUrl: form.getPublishedUrl(),
      formEditUrl: form.getEditUrl(),
      sheetUrl: ss.getUrl(),
    });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}`;

export function FormProvisionerAdmin({ data }: { data: FormProvisionerScreenData }) {
  const run = useCommand();
  const toast = useToast();
  const [guideOpen, setGuideOpen] = useState(false);

  const f = useZodForm(formProvisionerSchema, {
    defaultValues: {
      webAppUrl: data.webAppUrl ?? '',
      sharedSecret: data.sharedSecret ?? '',
    },
  });

  const submit = async (draft: FormProvisionerDraft) => {
    await run(
      'comms.saveFormProvisioner',
      { version: data.version, draft },
      { success: draft.webAppUrl ? 'Đã lưu cấu hình Google Apps Script tự động tạo Form' : 'Đã xóa cấu hình Google Apps Script' },
    );
  };

  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET);
      toast.success('Đã sao chép mã Google Apps Script!');
    } catch {
      toast.error('Trình duyệt không cho phép sao chép tự động.');
    }
  };

  return (
    <SectionCard
      title="Tự động tạo Google Form & Google Sheets (Apps Script)"
      subtitle="Quản trị viên cài đặt 1 lần cho toàn hệ thống để mỗi sự kiện tự động có biểu mẫu đăng ký và trang tính tổng hợp riêng"
      icon="settings"
      actions={
        <Button variant="ghost" icon="file-text" onClick={() => setGuideOpen(true)}>
          Xem mã Apps Script &amp; hướng dẫn cài đặt 1 lần
        </Button>
      }
    >
      <div className="space-y-4">
        {data.envConfigured && !data.webAppUrl && (
          <Alert tone="info" title="Đang sử dụng biến môi trường máy chủ (GOOGLE_APPS_SCRIPT_URL)">
            Máy chủ đã cấu hình sẵn Apps Script mặc định qua biến môi trường. Quản trị viên có thể nhập URL mới bên dưới để ghi đè bất kỳ lúc nào.
          </Alert>
        )}
        <Form form={f} onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-12">
            <div className="md:col-span-8">
              <FormField
                label="URL Web App Google Apps Script của đơn vị"
                name="webAppUrl"
                hint="Để trống và lưu nếu muốn gỡ liên kết (chỉ định dạng https://script.google.com/macros/s/.../exec)."
              >
                <TextInput name="webAppUrl" type="url" placeholder="https://script.google.com/macros/s/.../exec" autoComplete="off" />
              </FormField>
            </div>
            <div className="md:col-span-4">
              <FormField label="Mã bảo mật SCE_PROVISION_SECRET (tùy chọn)" name="sharedSecret">
                <TextInput name="sharedSecret" type="password" placeholder="Tùy chọn" autoComplete="off" />
              </FormField>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" icon="check" loading={f.formState.isSubmitting}>
              Lưu cấu hình Apps Script
            </Button>
            <span className="text-xs text-ink-muted">
              Chuyên viên phụ trách sự kiện sẽ không thấy mục này và chỉ dùng kết quả Form/Sheet được tự động tạo.
            </span>
          </div>
        </Form>
      </div>

      {guideOpen && (
        <Dialog
          open
          onClose={() => setGuideOpen(false)}
          size="3xl"
          icon="file-text"
          title="Hướng dẫn Quản trị viên cài đặt Google Apps Script (1 lần duy nhất)"
          subtitle="Hoặc lấy trực tiếp file scripts/google-apps-script/sce-rsvp-provisioner.gs trong mã nguồn"
          footer={<Button variant="secondary" onClick={() => setGuideOpen(false)}>Đóng</Button>}
        >
          <div className="space-y-4 text-sm text-ink-2">
            <Alert tone="info" title="Cơ chế hoạt động">
              Khi tạo sự kiện hoặc khi mở tab Google Form lần đầu, máy chủ SCE gọi Web App Apps Script này để tự động tạo Google Form chuẩn RSVP (mở quyền chỉnh sửa cho chuyên viên), tạo Google Sheet liên kết sẵn và mở quyền xem để đồng bộ phản hồi.
            </Alert>
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>Mở <strong>script.google.com</strong> bằng tài khoản Google Drive dùng chung của đơn vị và bấm <strong>New project</strong>.</li>
              <li>Xóa nội dung mặc định và dán đoạn mã dưới đây vào.</li>
              <li>Bấm <strong>Deploy → New deployment → Web app</strong>; chọn <em>Execute as: Me</em> và <em>Who has access: Anyone</em>.</li>
              <li>Cấp quyền Forms, Sheets và Drive khi Google hỏi, sau đó dán URL Web App vào biểu mẫu bên ngoài.</li>
            </ol>
            <div className="flex justify-end">
              <Button variant="secondary" icon="copy" onClick={() => void copyScript()}>Sao chép mã Apps Script</Button>
            </div>
            <pre className="max-h-96 overflow-auto rounded-control border border-line bg-surface-2 p-3 text-xs text-ink">
              <code>{APPS_SCRIPT_SNIPPET}</code>
            </pre>
          </div>
        </Dialog>
      )}
    </SectionCard>
  );
}
