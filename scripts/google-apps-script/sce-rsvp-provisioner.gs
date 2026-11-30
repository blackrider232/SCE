/**
 * Google Apps Script Web App cho Phần mềm Quản lý Sự kiện SCE.
 * Chức năng:
 * 1. Nhận thông tin sự kiện qua POST -> Tự động tạo Google Form chuẩn RSVP,
 *    tạo Google Sheet lưu phản hồi, gắn Form -> Sheet và bật quyền xem công khai (CSV sync).
 * 2. Cấu hình & thực thi trigger gửi email xác nhận cho đại biểu ngay sau khi đăng ký Form thành công
 *    (khi sự kiện bật tùy chọn gửi email xác nhận).
 *
 * Cách triển khai (Quản trị viên thực hiện 1 lần cho toàn hệ thống):
 * 1. Truy cập https://script.google.com -> Dự án mới.
 * 2. Dán toàn bộ mã này vào Code.gs.
 * 3. (Tùy chọn bảo mật) Vào Project Settings -> Script properties -> thêm key SCE_PROVISION_SECRET.
 * 4. Bấm Deploy -> New deployment -> Web app -> Execute as: "Me" -> Who has access: "Anyone".
 *    (Nếu cập nhật mã từ bản cũ: Deploy -> Manage deployments -> Edit -> New version).
 * 5. Cấp đầy đủ quyền Forms, Sheets, Drive, Gmail (MailApp) và Triggers khi Google hỏi.
 * 6. Vào mục "Quản trị -> Hòm thư gửi thư" (/admin/settings/integrations) trên phần mềm SCE và dán Web App URL.
 */

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) || '{}';
    var payload = JSON.parse(raw);

    var expectedSecret = PropertiesService.getScriptProperties().getProperty('SCE_PROVISION_SECRET') || '';
    if (expectedSecret && payload.secret !== expectedSecret) {
      return jsonOut({ ok: false, error: 'Sai mã bảo mật (secret) Apps Script.' });
    }

    if (payload.action === 'updateConfirmationEmail') {
      var targetFormId = String(payload.formId || '').trim();
      if (!targetFormId) {
        return jsonOut({ ok: false, error: 'Thiếu formId để cập nhật cấu hình email xác nhận.' });
      }
      var targetForm = FormApp.openById(targetFormId);
      configureConfirmationEmail(targetForm, payload);
      return jsonOut({
        ok: true,
        formId: targetForm.getId(),
        sendConfirmationEmail: !!payload.sendConfirmationEmail,
      });
    }

    var eventName = String(payload.eventName || 'Sự kiện SCE').trim();
    var eventDate = String(payload.eventDate || '').trim();
    var eventTime = String(payload.eventTime || '').trim();
    var location = String(payload.location || '').trim();
    var orgName = String(payload.orgName || 'Trung tâm Xúc tiến đầu tư và Hỗ trợ doanh nghiệp Hà Nội (SCE)').trim();

    var descParts = ['Phiếu đăng ký và xác nhận tham dự: ' + eventName];
    if (eventDate) descParts.push('Thời gian: ' + (eventTime ? eventTime + ', ' : '') + eventDate);
    if (location) descParts.push('Địa điểm: ' + location);
    descParts.push('Đơn vị tổ chức: ' + orgName);

    var form = FormApp.create('Đăng ký tham dự - ' + eventName);
    form.setTitle('Đăng ký tham dự: ' + eventName);
    form.setDescription(descParts.join('\n'));
    form.setCollectEmail(false);
    form.setAllowResponseEdits(true);
    form.setShowLinkToRespondAgain(true);

    form.addTextItem().setTitle('Họ và tên').setRequired(true);
    form.addTextItem().setTitle('Chức danh / Chức vụ').setRequired(false);
    form.addTextItem().setTitle('Cơ quan / Đơn vị').setRequired(true);
    form.addTextItem().setTitle('Email').setRequired(!!payload.sendConfirmationEmail);
    form.addTextItem().setTitle('Số điện thoại').setRequired(false);

    var rsvpItem = form.addMultipleChoiceItem();
    rsvpItem.setTitle('Xác nhận tham dự').setRequired(true);
    rsvpItem.setChoices([
      rsvpItem.createChoice('Tham dự'),
      rsvpItem.createChoice('Cử người đi thay'),
      rsvpItem.createChoice('Không tham dự'),
    ]);

    form.addTextItem().setTitle('Họ tên & chức vụ người đi thay (nếu cử người đi thay)').setRequired(false);

    var banquetItem = form.addMultipleChoiceItem();
    banquetItem.setTitle('Đăng ký dự tiệc chiêu đãi').setRequired(false);
    banquetItem.setChoices([
      banquetItem.createChoice('Có'),
      banquetItem.createChoice('Không'),
    ]);

    form.addParagraphTextItem().setTitle('Ghi chú / Yêu cầu đón tiếp').setRequired(false);

    var ss = SpreadsheetApp.create('Phản hồi RSVP - ' + eventName);
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());

    // Bật quyền chỉnh sửa cho biểu mẫu để chuyên viên bấm "Chỉnh sửa link đăng ký đại biểu" sửa trực tiếp
    DriveApp.getFileById(form.getId()).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.EDIT);
    if (payload.editorEmail) {
      try {
        form.addEditor(String(payload.editorEmail).trim());
      } catch (ignore) {}
    }

    // Bật quyền xem cho bất kỳ ai có liên kết để phần mềm SCE đọc được dữ liệu phản hồi CSV và chuyên viên mở xem Sheet
    DriveApp.getFileById(ss.getId()).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    configureConfirmationEmail(form, payload);

    return jsonOut({
      ok: true,
      formId: form.getId(),
      formUrl: form.getPublishedUrl(),
      formEditUrl: form.getEditUrl(),
      sheetId: ss.getId(),
      sheetUrl: ss.getUrl(),
      sendConfirmationEmail: !!payload.sendConfirmationEmail,
    });
  } catch (err) {
    return jsonOut({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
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
    if (title.indexOf('email') !== -1) {
      items[i].asTextItem().setRequired(enabled);
    }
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
  var formId = e.source.getId();
  var rawCfg = PropertiesService.getScriptProperties().getProperty('FORM_CFG_' + formId);
  if (!rawCfg) return;

  var cfg = JSON.parse(rawCfg);
  if (!cfg || !cfg.enabled) return;

  var email = '';
  try {
    email = String(e.response.getRespondentEmail() || '').trim();
  } catch (ignore) {}

  var name = '';
  var org = '';
  var rsvp = '';
  var banquet = '';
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

  var subject = 'Xác nhận đăng ký tham dự: ' + cfg.eventName;
  var when = (cfg.eventTime ? cfg.eventTime + ', ' : '') + cfg.eventDate;
  var lines = [
    'Kính gửi ' + (name || 'Quý đại biểu') + (org ? ' (' + org + ')' : '') + ',',
    '',
    cfg.orgName + ' xác nhận đã tiếp nhận thông tin đăng ký tham dự sự kiện của Quý đại biểu:',
    '- Sự kiện: ' + cfg.eventName,
  ];
  if (when) lines.push('- Thời gian: ' + when);
  if (cfg.location) lines.push('- Địa điểm: ' + cfg.location);
  if (rsvp) lines.push('- Trạng thái đăng ký: ' + rsvp);
  if (banquet) lines.push('- Đăng ký dự tiệc: ' + banquet);
  lines.push('', 'Trân trọng cảm ơn và rất hân hạnh được đón tiếp Quý đại biểu!');

  var htmlLines = [
    '<p>Kính gửi <strong>' + escapeHtml(name || 'Quý đại biểu') + '</strong>' + (org ? ' (' + escapeHtml(org) + ')' : '') + ',</p>',
    '<p>' + escapeHtml(cfg.orgName) + ' xác nhận đã tiếp nhận thông tin đăng ký tham dự sự kiện của Quý đại biểu:</p>',
    '<ul>',
    '<li><strong>Sự kiện:</strong> ' + escapeHtml(cfg.eventName) + '</li>',
    when ? '<li><strong>Thời gian:</strong> ' + escapeHtml(when) + '</li>' : '',
    cfg.location ? '<li><strong>Địa điểm:</strong> ' + escapeHtml(cfg.location) + '</li>' : '',
    rsvp ? '<li><strong>Trạng thái đăng ký:</strong> ' + escapeHtml(rsvp) + '</li>' : '',
    banquet ? '<li><strong>Đăng ký dự tiệc:</strong> ' + escapeHtml(banquet) + '</li>' : '',
    '</ul>',
    '<p>Trân trọng cảm ơn và rất hân hạnh được đón tiếp Quý đại biểu!</p>',
  ].filter(Boolean);

  MailApp.sendEmail({
    to: email,
    subject: subject,
    body: lines.join('\n'),
    htmlBody: htmlLines.join('\n'),
  });
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
