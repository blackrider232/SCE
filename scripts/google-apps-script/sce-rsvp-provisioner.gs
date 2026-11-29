/**
 * Google Apps Script Web App cho Phần mềm Quản lý Sự kiện SCE.
 * Chức năng: Nhận thông tin sự kiện qua POST -> Tự động tạo Google Form chuẩn RSVP,
 * tạo Google Sheet lưu phản hồi, gắn Form -> Sheet và bật quyền xem công khai (CSV sync).
 *
 * Cách triển khai (Quản trị viên thực hiện 1 lần cho toàn hệ thống):
 * 1. Truy cập https://script.google.com -> Dự án mới.
 * 2. Dán toàn bộ mã này vào Code.gs.
 * 3. (Tùy chọn bảo mật) Vào Project Settings -> Script properties -> thêm key SCE_PROVISION_SECRET.
 * 4. Bấm Deploy -> New deployment -> Web app -> Execute as: "Me" -> Who has access: "Anyone".
 * 5. Vào mục "Quản trị → Hòm thư gửi thư" (/admin/settings/integrations) trên phần mềm SCE và dán Web App URL.
 */

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) || '{}';
    var payload = JSON.parse(raw);

    var expectedSecret = PropertiesService.getScriptProperties().getProperty('SCE_PROVISION_SECRET') || '';
    if (expectedSecret && payload.secret !== expectedSecret) {
      return jsonOut({ ok: false, error: 'Sai mã bảo mật (secret) Apps Script.' });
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
    form.addTextItem().setTitle('Email').setRequired(false);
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

    return jsonOut({
      ok: true,
      formId: form.getId(),
      formUrl: form.getPublishedUrl(),
      formEditUrl: form.getEditUrl(),
      sheetId: ss.getId(),
      sheetUrl: ss.getUrl(),
    });
  } catch (err) {
    return jsonOut({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
