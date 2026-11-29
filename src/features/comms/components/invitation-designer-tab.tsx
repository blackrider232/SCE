'use client';

import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, SectionCard, useToast } from '@/components/ui';
import type { EventId, GuestId, SafeUrl } from '@/core/brand';
import { encodeCheckinPayload } from '@/core/checkin-code';
import { fileNameStem } from '@/core/text';
import { dataUrlBytes } from '../domain/compose';

export interface DesignedInvitationAttachment {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
  previewUrl: string;
}

export function InvitationDesignerTab({
  eventId,
  eventName,
  sampleGuestId,
  formUrl,
  attached,
  onAttachToEmail,
  onClearAttached,
}: {
  eventId: EventId;
  eventName: string;
  sampleGuestId: GuestId | null;
  formUrl: SafeUrl | null;
  attached: DesignedInvitationAttachment | null;
  onAttachToEmail: (item: DesignedInvitationAttachment) => void;
  onClearAttached: () => void;
}) {
  const toast = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imageSrc, setImageSrc] = useState<string | null>(attached?.previewUrl ?? null);
  const [fileName, setFileName] = useState<string>(attached?.filename ?? `GiayMoi_${fileNameStem(eventName, 30)}.png`);
  const [loadedImg, setLoadedImg] = useState<{ src: string; img: HTMLImageElement } | null>(null);
  const [overlayQr, setOverlayQr] = useState(Boolean(formUrl));
  const [qrSource, setQrSource] = useState<'form' | 'checkin'>(formUrl ? 'form' : 'checkin');
  const [qrXPercent, setQrXPercent] = useState(82);
  const [qrYPercent, setQrYPercent] = useState(78);
  const [qrSizePercent, setQrSizePercent] = useState(18);
  const [qrWhiteBox, setQrWhiteBox] = useState(true);

  useEffect(() => {
    if (!imageSrc) return;
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (active) setLoadedImg({ src: imageSrc, img });
    };
    img.src = imageSrc;
    return () => { active = false; };
  }, [imageSrc]);

  const activeImg = imageSrc && loadedImg?.src === imageSrc ? loadedImg.img : null;

  const qrPayload =
    qrSource === 'form' && formUrl
      ? formUrl
      : encodeCheckinPayload(eventId, sampleGuestId ?? ('00000000-0000-4000-8000-000000000001' as GuestId));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeImg) return;
    const w = activeImg.naturalWidth || activeImg.width || 1200;
    const h = activeImg.naturalHeight || activeImg.height || 800;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(activeImg, 0, 0, w, h);

    if (overlayQr && qrPayload) {
      try {
        const { modules } = QRCode.create(qrPayload, { errorCorrectionLevel: 'M' });
        const n = modules.size;
        const size = Math.max(80, Math.round(Math.min(w, h) * (qrSizePercent / 100)));
        const pad = Math.max(6, Math.round(size * 0.08));
        const cx = Math.round((w * qrXPercent) / 100);
        const cy = Math.round((h * qrYPercent) / 100);
        const left = Math.max(8, Math.min(w - size - 8, cx - Math.round(size / 2)));
        const top = Math.max(8, Math.min(h - size - 8, cy - Math.round(size / 2)));

        if (qrWhiteBox) {
          ctx.fillStyle = 'rgb(255, 255, 255)';
          ctx.fillRect(left, top, size, size);
        }
        const cell = (size - pad * 2) / n;
        ctx.fillStyle = 'rgb(0, 0, 0)';
        for (let r = 0; r < n; r += 1) {
          for (let c = 0; c < n; c += 1) {
            if (modules.get(c, r)) {
              const px = left + pad + c * cell;
              const py = top + pad + r * cell;
              const pw = Math.ceil(left + pad + (c + 1) * cell) - Math.floor(px);
              const ph = Math.ceil(top + pad + (r + 1) * cell) - Math.floor(py);
              ctx.fillRect(Math.floor(px), Math.floor(py), Math.max(1, pw), Math.max(1, ph));
            }
          }
        }
      } catch {
        // Skip QR draw if payload is empty
      }
    }
  }, [activeImg, overlayQr, qrPayload, qrXPercent, qrYPercent, qrSizePercent, qrWhiteBox]);

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.warning('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP).');
      return;
    }
    const baseName = fileNameStem(file.name.replace(/\.[^.]+$/, ''), 48) || 'GiayMoi';
    setFileName(`${baseName}.png`);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result;
      if (typeof result === 'string') setImageSrc(result);
    };
    reader.readAsDataURL(file);
  };

  const exportDataUrl = (): string | null => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedImg) {
      toast.warning('Vui lòng tải lên file ảnh giấy mời trước.');
      return null;
    }
    return canvas.toDataURL('image/png');
  };

  const downloadPng = () => {
    const dataUrl = exportDataUrl();
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.download = fileName;
    a.href = dataUrl;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success(`Đã tải file giấy mời: ${fileName}`);
  };

  const attachToEmail = () => {
    const dataUrl = exportDataUrl();
    if (!dataUrl) return;
    const bytes = dataUrlBytes(dataUrl);
    onAttachToEmail({
      filename: fileName,
      contentType: 'image/png',
      bytes,
      previewUrl: dataUrl,
    });
    toast.success('Đã đính kèm ảnh giấy mời vào email gửi đại biểu.');
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <SectionCard
          title="Tải lên & tùy chỉnh giấy mời"
          subtitle="Upload file thiết kế giấy mời dưới dạng ảnh (PNG/JPG) và tùy chọn chèn mã QR"
          icon="upload"
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="invitation-image-upload" className="block text-sm font-medium text-ink">
                Chọn file giấy mời (dạng ảnh)
              </label>
              <input
                id="invitation-image-upload"
                type="file"
                accept="image/*"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
                className="block w-full text-sm text-ink file:mr-3 file:rounded-control file:border file:border-line file:bg-surface-2 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink"
              />
              <p className="text-xs text-ink-muted">Hỗ trợ PNG, JPG, JPEG, WebP. Ảnh sẽ được giữ nguyên kích thước gốc khi xuất hoặc gửi email.</p>
            </div>

            {attached && (
              <Alert tone="success" title={`Đang đính kèm vào email: ${attached.filename}`}>
                <div className="mt-1 flex items-center gap-2">
                  <Button variant="ghost" icon="x" onClick={onClearAttached}>Gỡ đính kèm khỏi email</Button>
                </div>
              </Alert>
            )}

            <div className="space-y-3 border-t border-line pt-3">
              <Checkbox
                name="overlayQr"
                checked={overlayQr}
                onChange={setOverlayQr}
                label="Chèn mã QR lên ảnh giấy mời"
                description="Tùy chọn ghép trực tiếp mã QR Google Form hoặc mã QR Check-in mẫu lên ảnh"
              />

              {overlayQr && (
                <div className="space-y-3 rounded-control border border-line bg-surface-2 p-3">
                  <div className="space-y-1">
                    <span className="block text-xs font-medium text-ink">Nội dung mã QR</span>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant={qrSource === 'form' ? 'primary' : 'secondary'}
                        disabled={!formUrl}
                        onClick={() => setQrSource('form')}
                      >
                        QR Google Form
                      </Button>
                      <Button
                        type="button"
                        variant={qrSource === 'checkin' ? 'primary' : 'secondary'}
                        onClick={() => setQrSource('checkin')}
                      >
                        QR Check-in mẫu
                      </Button>
                    </div>
                    {!formUrl && (
                      <p className="text-xs text-ink-muted">Chưa có link Google Form; hãy cấu hình ở tab Google Form để dùng QR đăng ký RSVP.</p>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="block text-xs text-ink-2">
                      Vị trí ngang ({qrXPercent}%)
                      <input type="range" min={10} max={90} value={qrXPercent} onChange={(e) => setQrXPercent(Number(e.target.value))} className="mt-1 w-full" />
                    </label>
                    <label className="block text-xs text-ink-2">
                      Vị trí dọc ({qrYPercent}%)
                      <input type="range" min={10} max={90} value={qrYPercent} onChange={(e) => setQrYPercent(Number(e.target.value))} className="mt-1 w-full" />
                    </label>
                    <label className="block text-xs text-ink-2">
                      Cỡ QR ({qrSizePercent}%)
                      <input type="range" min={10} max={35} value={qrSizePercent} onChange={(e) => setQrSizePercent(Number(e.target.value))} className="mt-1 w-full" />
                    </label>
                  </div>

                  <Checkbox
                    name="qrWhiteBox"
                    checked={qrWhiteBox}
                    onChange={setQrWhiteBox}
                    label="Thêm nền trắng sau mã QR để dễ quét"
                  />
                </div>
              )}
            </div>

            {loadedImg && (
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                <Button icon="mail" onClick={attachToEmail}>Đính kèm gửi Email</Button>
                <Button variant="secondary" icon="download" onClick={downloadPng}>Tải ảnh (.png)</Button>
                <Button
                  variant="ghost"
                  icon="trash"
                  onClick={() => {
                    setImageSrc(null);
                    setLoadedImg(null);
                    onClearAttached();
                  }}
                >
                  Xóa ảnh
                </Button>
              </div>
            )}
          </div>
        </SectionCard>
      </div>

      <div className="lg:col-span-7">
        <SectionCard
          title="Xem trước thiết kế thư mời"
          subtitle="Ảnh hoàn chỉnh sau khi upload và ghép QR"
          icon="eye"
        >
          {loadedImg ? (
            <div className="overflow-auto rounded-control border border-line bg-surface-2 p-3 text-center">
              <canvas ref={canvasRef} aria-label="Xem trước ảnh giấy mời" className="mx-auto max-w-full rounded-control shadow-card" />
            </div>
          ) : (
            <div className="flex min-h-64 flex-col items-center justify-center rounded-control border border-dashed border-line bg-surface-2 p-6 text-center text-sm text-ink-muted">
              <p className="font-medium text-ink">Chưa có ảnh giấy mời nào được tải lên</p>
              <p className="mt-1 max-w-md text-xs">
                Chọn file ảnh giấy mời ở cột bên trái để xem trước, chèn thêm mã QR (nếu cần), tải về hoặc đính kèm trực tiếp vào email gửi đại biểu.
              </p>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
