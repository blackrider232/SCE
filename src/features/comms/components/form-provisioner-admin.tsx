'use client';

// System-wide Google Apps Script auto-provisioner config (/admin/settings/integrations).
// Admin configures this once for the entire unit so events automatically create linked
// Google Forms + Google Sheets and optionally trigger post-submission confirmation emails.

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

    if (payload.action === 'updateConfirmationEmail') {
      var targetFormId = String(payload.formId || '').trim();
      if (!targetFormId) {
        return jsonOut({ ok: false, error: 'Thiếu formId để cập nhật cấu hình email xác nhận.' });
      }
      var targetForm = FormApp.openById(targetFormId);
      configureConfirmationEmail(targetForm, payload);
      return jsonOut({ ok: true, formId: targetForm.getId(), sendConfirmationEmail: !!payload.sendConfirmationEmail });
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
    form.addTextItem().setTitle('Email').setRequired(!!payload.sendConfirmationEmail);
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
    configureConfirmationEmail(form, payload);

    return jsonOut({
      ok: true,
      formId: form.getId(),
      formUrl: form.getPublishedUrl(),
      formEditUrl: form.getEditUrl(),
      sheetUrl: ss.getUrl(),
      sendConfirmationEmail: !!payload.sendConfirmationEmail,
    });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function configureConfirmationEmail(form, payload) {
  var formId = form.getId();
  var enabled = !!payload.sendConfirmationEmail;
  var cfg = {
    enabled: enabled,
    eventName: String(payload.eventName || form.getTitle() || 'Sự kiện SCE').trim(),
    eventDate: String(payload.eventDate || '').trim(),
    eventTime: String(payload.eventTime || '').trim(),
    location: String(payload.location || '').trim(),
    orgName: String(payload.orgName || 'Trung tâm Xúc tiến đầu tư và Hỗ trợ doanh nghiệp Hà Nội (SCE)').trim(),
  };
  PropertiesService.getScriptProperties().setProperty('FORM_CFG_' + formId, JSON.stringify(cfg));

  var items = form.getItems(FormApp.ItemType.TEXT);
  for (var i = 0; i < items.length; i++) {
    var title = String(items[i].getTitle() || '').toLowerCase();
    if (title.indexOf('email') !== -1) items[i].asTextItem().setRequired(enabled);
  }

  var triggers = ScriptApp.getProjectTriggers();
  for (var j = 0; j < triggers.length; j++) {
    var tr = triggers[j];
    if (tr.getHandlerFunction() === 'onSceFormSubmit' && tr.getTriggerSourceId() === formId) {
      ScriptApp.deleteTrigger(tr);
    }
  }
  if (enabled) {
    ScriptApp.newTrigger('onSceFormSubmit').forForm(form).onFormSubmit().create();
  }
}

function onSceFormSubmit(e) {
  if (!e || !e.source || !e.response) return;
  var rawCfg = PropertiesService.getScriptProperties().getProperty('FORM_CFG_' + e.source.getId());
  if (!rawCfg) return;
  var cfg = JSON.parse(rawCfg);
  if (!cfg || !cfg.enabled) return;

  var email = '';
  try { email = String(e.response.getRespondentEmail() || '').trim(); } catch (ignore) {}
  var name = '', org = '', rsvp = '', banquet = '';
  var responses = e.response.getItemResponses();
  for (var i = 0; i < responses.length; i++) {
    var ir = responses[i];
    var title = String(ir.getItem().getTitle() || '').toLowerCase();
    var val = String(ir.getResponse() || '').trim();
    if (!val) continue;
    if (!email && title.indexOf('email') !== -1) email = val;
    else if (!name && (title.indexOf('họ và tên') !== -1 || title.indexOf('ho va ten') !== -1)) name = val;
    else if (!org && (title.indexOf('cơ quan') !== -1 || title.indexOf('đơn vị') !== -1)) org = val;
    else if (!rsvp && title.indexOf('xác nhận tham dự') !== -1) rsvp = val;
    else if (!banquet && title.indexOf('tiệc') !== -1) banquet = val;
  }
  if (!email || email.indexOf('@') === -1) return;

  var when = (cfg.eventTime ? cfg.eventTime + ', ' : '') + cfg.eventDate;
  var body = [
    'Kính gửi ' + (name || 'Quý đại biểu') + (org ? ' (' + org + ')' : '') + ',',
    '',
    cfg.orgName + ' xác nhận đã tiếp nhận thông tin đăng ký tham dự sự kiện của Quý đại biểu:',
    '- Sự kiện: ' + cfg.eventName,
    when ? '- Thời gian: ' + when : '',
    cfg.location ? '- Địa điểm: ' + cfg.location : '',
    rsvp ? '- Trạng thái đăng ký: ' + rsvp : '',
    banquet ? '- Đăng ký dự tiệc: ' + banquet : '',
    '',
    'Trân trọng cảm ơn và rất hân hạnh được đón tiếp Quý đại biểu!'
  ].filter(Boolean).join('\\n');

  MailApp.sendEmail({ to: email, subject: 'Xác nhận đăng ký tham dự: ' + cfg.eventName, body: body });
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
              Khi tạo sự kiện hoặc khi mở tab Google Form lần đầu, máy chủ SCE gọi Web App Apps Script này để tự động tạo Google Form chuẩn RSVP (mở quyền chỉnh sửa cho chuyên viên), tạo Google Sheet liên kết sẵn và thiết lập trigger gửi email xác nhận cho đại biểu nếu sự kiện bật tùy chọn này.
            </Alert>
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>Mở <strong>script.google.com</strong> bằng tài khoản Google Drive dùng chung của đơn vị và bấm <strong>New project</strong> (nếu cập nhật bản cũ, dùng <strong>Deploy → Manage deployments → Edit → New version</strong>).</li>
              <li>Xóa nội dung mặc định và dán đoạn mã dưới đây vào.</li>
              <li>Bấm <strong>Deploy → New deployment → Web app</strong>; chọn <em>Execute as: Me</em> và <em>Who has access: Anyone</em>.</li>
              <li>Cấp đầy đủ quyền <strong>Forms, Sheets, Drive, Gmail (MailApp) và Triggers</strong> khi Google hỏi, sau đó dán URL Web App vào biểu mẫu bên ngoài.</li>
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
