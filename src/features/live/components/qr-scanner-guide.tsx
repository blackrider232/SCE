'use client';

import { useState } from 'react';
import { Button, Icon } from '@/components/ui';

/** Hardware & setup guide for check-in QR scanning (2D USB/Bluetooth wedge, Unikey/EVKey EN mode, and HTTPS camera). */
export function QrScannerGuide({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-card border border-line bg-surface-2 px-3.5 py-2.5 text-xs text-ink-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium text-ink">
          <Icon name="qr-code" size={15} className="shrink-0 text-ink-muted" />
          <span>Thuyết minh thiết bị quét mã QR check-in (Máy quét 2D USB/Bluetooth &amp; Camera)</span>
        </div>
        <Button
          type="button"
          variant="ghost"
          icon={open ? 'chevron-up' : 'chevron-down'}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Thu gọn hướng dẫn' : 'Xem hướng dẫn thiết bị'}
        </Button>
      </div>
      {open && (
        <ul className="mt-2.5 grid gap-2 border-t border-line pt-2.5 sm:grid-cols-2">
          <li className="rounded-control border border-line bg-surface p-2.5">
            <p className="font-semibold text-ink">1. Máy quét QR 2D chuyên dụng (khuyên dùng)</p>
            <p className="mt-1 text-ink-muted">
              Chọn đầu đọc <strong>2D</strong> (đọc được QR cả trên giấy mời lẫn màn hình điện thoại) ở chế độ <strong>USB HID Keyboard Wedge</strong> hoặc <strong>Bluetooth HID</strong>: cắm là nhận như bàn phím và tự gửi phím Enter, không cần cài driver.
            </p>
          </li>
          <li className="rounded-control border border-line bg-surface p-2.5">
            <p className="font-semibold text-ink">2. Lưu ý bộ gõ tiếng Việt (rất quan trọng)</p>
            <p className="mt-1 text-ink-muted">
              Trước khi quét bằng máy cầm tay/để bàn, cần chuyển <strong>Unikey / EVKey</strong> về chế độ <strong>EN (gõ tiếng Anh)</strong> để máy quét không bị biến đổi ký tự mã QR. Đặt con trỏ vào ô tìm kiếm hoặc hộp thoại Quét QR rồi bắn mã.
            </p>
          </li>
          <li className="rounded-control border border-line bg-surface p-2.5">
            <p className="font-semibold text-ink">3. Camera điện thoại / tablet / laptop</p>
            <p className="mt-1 text-ink-muted">
              Bấm nút <strong>Quét mã QR check-in</strong> và cấp quyền Camera cho trình duyệt (yêu cầu mở phần mềm qua giao thức bảo mật HTTPS trên Chrome/Edge/Safari đời mới).
            </p>
          </li>
          <li className="rounded-control border border-line bg-surface p-2.5">
            <p className="font-semibold text-ink">4. Nhập tay dự phòng khi mã mờ / thiếu sáng</p>
            <p className="mt-1 text-ink-muted">
              Gõ trực tiếp <strong>mã check-in 6 ký tự</strong> in dưới mã QR trên thẻ, hoặc gõ họ tên / số điện thoại của đại biểu rồi nhấn <kbd className="rounded border border-line px-1">Enter</kbd> để check-in ngay.
            </p>
          </li>
        </ul>
      )}
    </div>
  );
}
