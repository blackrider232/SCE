'use client';

// QR Code Designer for the event's Google Form, adapted from https://github.com/blackrider232/qrcode
// with 11 frame styles and optional centered logo (color or grayscale), rendered on HTML5 Canvas using `qrcode`.

import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { Button, IconButton, SectionCard, useToast } from '@/components/ui';
import { fileNameStem } from '@/core/text';

export type QrFrameStyle = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10';

export const QR_FRAME_OPTIONS: ReadonlyArray<{ value: QrFrameStyle; label: string }> = [
  { value: '0', label: '0. Không có viền' },
  { value: '1', label: '1. Viền xanh Zalo (Đứt khúc)' },
  { value: '2', label: '2. Viền đen cổ điển' },
  { value: '3', label: '3. Viền góc quét (Scanner)' },
  { value: '4', label: '4. Viền nét đứt nhẹ nhàng' },
  { value: '5', label: '5. Khung tiêu đề trên (Xanh)' },
  { value: '6', label: '6. Khung ảnh Polaroid (Cổ điển)' },
  { value: '7', label: '7. Viền kép tinh tế (Xanh lá)' },
  { value: '8', label: '8. Viền Gradient (Đỏ - Tím)' },
  { value: '9', label: '9. Viền bo tròn tối giản (Xám)' },
  { value: '10', label: '10. Cảnh báo đỏ (Nổi bật)' },
];

const WHITE = 'rgb(255, 255, 255)';
const BLACK = 'rgb(0, 0, 0)';
const ZALO_BLUE = 'rgb(9, 46, 93)';
const CLASSIC_DARK = 'rgb(26, 26, 26)';
const TECH_BLUE = 'rgb(0, 123, 255)';
const DASH_GRAY = 'rgb(73, 80, 87)';
const POLAROID_BG = 'rgb(244, 244, 244)';
const POLAROID_INK = 'rgb(51, 51, 51)';
const DOUBLE_GREEN = 'rgb(40, 167, 69)';
const QR_GREEN = 'rgb(30, 126, 52)';
const GRAD_START = 'rgb(255, 0, 128)';
const GRAD_END = 'rgb(121, 40, 202)';
const SOFT_GRAY = 'rgb(233, 236, 239)';
const ALERT_RED = 'rgb(220, 53, 69)';

function drawRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number, isStroke: boolean) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  if (isStroke) ctx.stroke();
  else ctx.fill();
}

function drawCorners(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, size: number, weight: number) {
  ctx.lineWidth = weight;
  ctx.beginPath(); ctx.moveTo(x, y + size); ctx.lineTo(x, y); ctx.lineTo(x + size, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + w - size, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + size); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y + h - size); ctx.lineTo(x, y + h); ctx.lineTo(x + size, y + h); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + w - size, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - size); ctx.stroke();
}

function qrDarkColor(frameStyle: QrFrameStyle): string {
  if (frameStyle === '1') return ZALO_BLUE;
  if (frameStyle === '5') return TECH_BLUE;
  if (frameStyle === '7') return QR_GREEN;
  if (frameStyle === '10') return ALERT_RED;
  return BLACK;
}

function drawFramedQr(
  canvas: HTMLCanvasElement,
  text: string,
  frameStyle: QrFrameStyle,
  logoImg: HTMLImageElement | null,
  logoColor: 'color' | 'bw',
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let qrX = 60;
  let qrY = 60;
  if (frameStyle === '0') {
    canvas.width = 320;
    canvas.height = 320;
    ctx.fillStyle = WHITE;
    ctx.fillRect(0, 0, 320, 320);
    qrX = 20;
    qrY = 20;
  } else {
    canvas.width = 400;
    canvas.height = 400;
    ctx.fillStyle = WHITE;
    ctx.fillRect(0, 0, 400, 400);
  }

  switch (frameStyle) {
    case '0':
      break;
    case '1':
      ctx.fillStyle = ZALO_BLUE;
      ctx.fillRect(0, 0, 400, 400);
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = 4;
      drawRoundRect(ctx, 20, 20, 360, 360, 15, true);
      ctx.fillStyle = ZALO_BLUE;
      ctx.fillRect(150, 10, 100, 20);
      ctx.fillRect(150, 370, 100, 20);
      ctx.fillRect(10, 150, 20, 100);
      ctx.fillRect(370, 150, 20, 100);
      ctx.fillStyle = WHITE;
      ctx.font = 'bold 14px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SCAN ME', 200, 20);
      ctx.fillText('SCAN ME', 200, 380);
      ctx.save(); ctx.translate(20, 200); ctx.rotate(-Math.PI / 2); ctx.fillText('SCAN ME', 0, 0); ctx.restore();
      ctx.save(); ctx.translate(380, 200); ctx.rotate(Math.PI / 2); ctx.fillText('SCAN ME', 0, 0); ctx.restore();
      ctx.fillStyle = WHITE;
      drawRoundRect(ctx, 45, 45, 310, 310, 12, false);
      break;
    case '2':
      ctx.fillStyle = CLASSIC_DARK;
      drawRoundRect(ctx, 0, 0, 400, 400, 20, false);
      ctx.fillStyle = WHITE;
      drawRoundRect(ctx, 20, 20, 360, 320, 12, false);
      ctx.fillStyle = WHITE;
      ctx.font = 'bold 24px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SCAN ME', 200, 370);
      qrX = 60;
      qrY = 40;
      break;
    case '3':
      ctx.strokeStyle = TECH_BLUE;
      drawCorners(ctx, 20, 20, 360, 360, 50, 8);
      ctx.fillStyle = BLACK;
      ctx.font = 'bold 22px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SCAN ME', 200, 360);
      qrX = 60;
      qrY = 50;
      break;
    case '4':
      ctx.strokeStyle = DASH_GRAY;
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 10]);
      drawRoundRect(ctx, 15, 15, 370, 370, 15, true);
      ctx.setLineDash([]);
      break;
    case '5':
      ctx.fillStyle = TECH_BLUE;
      drawRoundRect(ctx, 10, 10, 380, 380, 20, false);
      ctx.fillStyle = WHITE;
      drawRoundRect(ctx, 10, 70, 380, 320, 20, false);
      ctx.fillStyle = WHITE;
      ctx.font = 'bold 22px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SCAN ME', 200, 42);
      qrX = 60;
      qrY = 90;
      break;
    case '6':
      ctx.fillStyle = POLAROID_BG;
      ctx.fillRect(0, 0, 400, 400);
      ctx.fillStyle = WHITE;
      ctx.shadowColor = 'rgba(0,0,0,0.15)';
      ctx.shadowBlur = 15;
      ctx.shadowOffsetY = 5;
      ctx.fillRect(25, 25, 350, 350);
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = POLAROID_INK;
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Scan Me!', 200, 350);
      qrX = 60;
      qrY = 45;
      break;
    case '7':
      ctx.strokeStyle = DOUBLE_GREEN;
      ctx.lineWidth = 4;
      drawRoundRect(ctx, 10, 10, 380, 380, 15, true);
      ctx.lineWidth = 1;
      drawRoundRect(ctx, 18, 18, 364, 364, 10, true);
      break;
    case '8': {
      const grad = ctx.createLinearGradient(0, 0, 400, 400);
      grad.addColorStop(0, GRAD_START);
      grad.addColorStop(1, GRAD_END);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 10;
      drawRoundRect(ctx, 15, 15, 370, 370, 20, true);
      break;
    }
    case '9':
      ctx.strokeStyle = SOFT_GRAY;
      ctx.lineWidth = 20;
      drawRoundRect(ctx, 15, 15, 370, 370, 30, true);
      break;
    case '10':
      ctx.fillStyle = ALERT_RED;
      drawRoundRect(ctx, 0, 0, 400, 400, 20, false);
      ctx.fillStyle = WHITE;
      drawRoundRect(ctx, 15, 15, 370, 370, 10, false);
      ctx.strokeStyle = ALERT_RED;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      drawRoundRect(ctx, 25, 25, 350, 350, 8, true);
      ctx.setLineDash([]);
      ctx.fillStyle = ALERT_RED;
      drawRoundRect(ctx, 120, 10, 160, 35, 5, false);
      ctx.fillStyle = WHITE;
      ctx.font = 'bold 18px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('QUÉT MÃ', 200, 28);
      break;
  }

  const useHighEcc = Boolean(logoImg);
  const { modules } = QRCode.create(text, { errorCorrectionLevel: useHighEcc ? 'H' : 'M' });
  const n = modules.size;
  const qrSize = 280;
  const pad = 8;
  const cell = (qrSize - pad * 2) / n;

  ctx.fillStyle = WHITE;
  ctx.fillRect(qrX, qrY, qrSize, qrSize);
  ctx.fillStyle = qrDarkColor(frameStyle);
  for (let row = 0; row < n; row += 1) {
    for (let col = 0; col < n; col += 1) {
      if (modules.get(col, row)) {
        const px = qrX + pad + col * cell;
        const py = qrY + pad + row * cell;
        const pw = Math.ceil(qrX + pad + (col + 1) * cell) - Math.floor(px);
        const ph = Math.ceil(qrY + pad + (row + 1) * cell) - Math.floor(py);
        ctx.fillRect(Math.floor(px), Math.floor(py), Math.max(1, pw), Math.max(1, ph));
      }
    }
  }

  if (logoImg) {
    const logoSize = 70;
    const logoPad = 6;
    const lx = qrX + (qrSize - logoSize) / 2;
    const ly = qrY + (qrSize - logoSize) / 2;
    ctx.fillStyle = WHITE;
    drawRoundRect(ctx, lx - logoPad, ly - logoPad, logoSize + logoPad * 2, logoSize + logoPad * 2, 8, false);
    if (logoColor === 'bw') ctx.filter = 'grayscale(100%)';
    ctx.drawImage(logoImg, lx, ly, logoSize, logoSize);
    ctx.filter = 'none';
  }
}

export function FormQrDesignerCard({ eventName, formUrl }: { eventName: string; formUrl: string | null }) {
  const toast = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [linkInput, setLinkInput] = useState(formUrl ?? '');
  const [syncedUrl, setSyncedUrl] = useState(formUrl ?? '');
  const [frameStyle, setFrameStyle] = useState<QrFrameStyle>('1');
  const [useLogo, setUseLogo] = useState(false);
  const [logoColor, setLogoColor] = useState<'color' | 'bw'>('color');
  const [logoSrc, setLogoSrc] = useState<string | null>(null);
  const [loadedLogo, setLoadedLogo] = useState<{ src: string; img: HTMLImageElement } | null>(null);

  if ((formUrl ?? '') !== syncedUrl) {
    setSyncedUrl(formUrl ?? '');
    if (formUrl) setLinkInput(formUrl);
  }

  useEffect(() => {
    if (!useLogo || !logoSrc) return;
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (active) setLoadedLogo({ src: logoSrc, img });
    };
    img.src = logoSrc;
    return () => { active = false; };
  }, [logoSrc, useLogo]);

  const activeLogo = useLogo && logoSrc && loadedLogo?.src === logoSrc ? loadedLogo.img : null;
  const trimmed = linkInput.trim();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !trimmed) return;
    try {
      drawFramedQr(canvas, trimmed, frameStyle, activeLogo, logoColor);
    } catch {
      // Malformed or overly long input renders blank until corrected
    }
  }, [trimmed, frameStyle, activeLogo, logoColor]);

  const handleLogoUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result;
      if (typeof result === 'string') setLogoSrc(result);
    };
    reader.readAsDataURL(file);
  };

  const downloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas || !trimmed) {
      toast.warning('Vui lòng nhập hoặc liên kết đường dẫn Google Form để tạo mã QR.');
      return;
    }
    if (useLogo && !logoSrc) {
      toast.warning('Vui lòng chọn tệp logo để ghép vào giữa mã QR, hoặc chuyển sang "Không logo".');
      return;
    }
    const a = document.createElement('a');
    a.download = `QR_Google_Form_${fileNameStem(eventName, 40)}.png`;
    a.href = canvas.toDataURL('image/png');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success('Đã tải ảnh mã QR Google Form (.png)');
  };

  const copyLink = async () => {
    if (!trimmed) return;
    try {
      await navigator.clipboard.writeText(trimmed);
      toast.success('Đã sao chép đường link QR');
    } catch {
      toast.error('Trình duyệt không cho phép sao chép tự động.');
    }
  };

  return (
    <SectionCard
      title="Thiết kế mã QR cho Google Form"
      subtitle="Tự động tạo mã QR từ link Google Form, chọn khung viền và chèn logo đơn vị để in lên giấy mời hoặc standee"
      icon="qr-code"
      actions={
        trimmed ? (
          <div className="flex items-center gap-1">
            <IconButton icon="copy" label="Sao chép link trong QR" onClick={() => void copyLink()} />
            <Button variant="secondary" icon="download" onClick={downloadPng}>Tải ảnh QR (PNG)</Button>
          </div>
        ) : undefined
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="space-y-1">
            <label htmlFor="qr-form-link" className="block text-sm font-medium text-ink">
              1. Đường link tạo mã QR
            </label>
            <input
              id="qr-form-link"
              type="url"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              placeholder="Tự động lấy từ link Google Form của sự kiện, hoặc dán link vào đây..."
              className="h-10 w-full rounded-control border border-control-border bg-surface px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-line"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="qr-frame-style" className="block text-sm font-medium text-ink">
              2. Kiểu viền QR
            </label>
            <select
              id="qr-frame-style"
              value={frameStyle}
              onChange={(e) => setFrameStyle(e.target.value as QrFrameStyle)}
              className="h-10 w-full rounded-control border border-control-border bg-surface px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-line"
            >
              {QR_FRAME_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-medium text-ink">3. Logo ở giữa mã QR</span>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={!useLogo ? 'primary' : 'secondary'}
                pressed={!useLogo}
                onClick={() => setUseLogo(false)}
              >
                Không logo
              </Button>
              <Button
                type="button"
                variant={useLogo ? 'primary' : 'secondary'}
                pressed={useLogo}
                onClick={() => setUseLogo(true)}
              >
                Có logo ở giữa
              </Button>
            </div>

            {useLogo && (
              <div className="space-y-3 rounded-control border border-dashed border-line bg-surface-2 p-3">
                <div className="space-y-1">
                  <label htmlFor="qr-logo-upload" className="block text-xs font-medium text-ink-2">
                    Chọn ảnh logo (PNG / JPG / SVG)
                  </label>
                  <input
                    id="qr-logo-upload"
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleLogoUpload(e.target.files?.[0])}
                    className="block w-full text-sm text-ink file:mr-3 file:rounded-control file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-ink-2">Màu logo:</span>
                  <Button
                    type="button"
                    variant={logoColor === 'color' ? 'primary' : 'secondary'}
                    pressed={logoColor === 'color'}
                    onClick={() => setLogoColor('color')}
                  >
                    Có màu
                  </Button>
                  <Button
                    type="button"
                    variant={logoColor === 'bw' ? 'primary' : 'secondary'}
                    pressed={logoColor === 'bw'}
                    onClick={() => setLogoColor('bw')}
                  >
                    Đen trắng
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col items-center justify-center rounded-card border border-line bg-surface-2 p-4 lg:col-span-5">
          {trimmed ? (
            <div className="space-y-3 text-center">
              <canvas
                ref={canvasRef}
                aria-label="Xem trước mã QR Google Form"
                className="mx-auto max-w-full rounded-control border border-line bg-paper shadow-card"
              />
              <Button icon="download" onClick={downloadPng}>Lưu hình ảnh QR (.png)</Button>
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-ink-muted">
              <p className="font-medium text-ink">Chưa có đường link Google Form</p>
              <p className="mt-1 text-xs">Hãy tự động tạo hoặc lưu link Google Form ở mục cấu hình để sinh mã QR.</p>
            </div>
          )}
        </div>
      </div>
    </SectionCard>
  );
}
