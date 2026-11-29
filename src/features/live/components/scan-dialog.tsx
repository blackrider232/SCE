'use client';

// "Quét mã QR check-in": a real camera scanner where the browser has
// BarcodeDetector, and always a typed field that a USB or Bluetooth scanner
// (keyboard wedge: code then Enter) fills. Never a fake viewfinder (m5 BUG-10).
// The dialog stays open between scans so a queue moves quickly, and the last
// result says in large type who it was, where they sit and what they get.

import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { Alert, Badge, Button, CodeScanner, Dialog, Form, FormField, Icon, Switch, TextInput, useBeep, useZodForm } from '@/components/ui';
import { GUEST_GROUPS } from '@/core/vocab';
import type { RosterEntry } from '@/features/guests';
import { zoneOfSeat, type EventHall } from '@/features/venue';
import { useDesk, type CheckInDone, type ScanDone } from './desk-actions';

const codeForm = z.object({ code: z.string().trim().min(1, 'Nhập hoặc quét mã') });

type Line = { tone: 'success' | 'warning' | 'danger' | 'info'; text: string; guest?: RosterEntry };

const CHECK_IN: Record<CheckInDone, (name: string) => Line> = {
  checked_in: (name) => ({ tone: 'success', text: `Đã check-in: ${name}` }),
  already: (name) => ({ tone: 'warning', text: `${name} đã check-in từ trước` }),
  skipped_by_staff: (name) => ({ tone: 'info', text: `Không check-in: ${name} (đại biểu đã báo vắng)` }),
  failed: (name) => ({ tone: 'danger', text: `Chưa check-in được: ${name}. Xem thông báo lỗi rồi thử lại.` }),
};

function describe({ outcome, checkIn }: ScanDone): Line {
  switch (outcome.kind) {
    case 'ok': {
      const done = checkIn ?? 'failed';
      const line = CHECK_IN[done](outcome.guest.name);
      // Where to send the guest matters once they are in, also when they were in already.
      return done === 'checked_in' || done === 'already' ? { ...line, guest: outcome.guest } : line;
    }
    case 'already':
      return { ...CHECK_IN.already(outcome.guest.name), guest: outcome.guest };
    case 'ambiguous':
      return { tone: 'info', text: `${outcome.candidates.length} đại biểu khớp mã; chọn đúng người` };
    case 'other_event':
      return { tone: 'danger', text: `Mã thuộc sự kiện khác${outcome.eventName ? ` (${outcome.eventName})` : ''}` };
    case 'not_found':
      return { tone: 'danger', text: 'Không tìm thấy đại biểu khớp mã' };
  }
}

/** Seat, group and banquet of the guest just scanned, large enough to read at arm's length. */
function GuestFacts({ guest, hall }: { guest: RosterEntry; hall: EventHall | null }) {
  const zone = guest.seatCode && hall ? zoneOfSeat(hall, guest.seatCode) : null;
  return (
    <dl className="mt-2 grid grid-cols-3 gap-3 text-ink">
      <div className="min-w-0">
        <dt className="text-xs text-ink-muted">Ghế</dt>
        <dd className="font-mono text-2xl font-bold">{guest.seatCode ?? <span className="font-sans text-base font-semibold">Chưa xếp</span>}</dd>
        {zone && <dd className="text-xs break-words text-ink-2">{zone.name}</dd>}
      </div>
      <div className="min-w-0">
        <dt className="text-xs text-ink-muted">Nhóm khách</dt>
        <dd className="mt-1 flex flex-wrap items-center gap-1 text-base font-semibold break-words">
          {guest.isVip && <Badge tone="amber" icon="star">VIP</Badge>}
          <span>{GUEST_GROUPS[guest.group].label}</span>
        </dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs text-ink-muted">Suất tiệc</dt>
        <dd className="mt-1 flex items-center gap-1 text-base font-semibold">
          {guest.hasBanquet ? <><Icon name="check" size={16} />Có</> : 'Không'}
        </dd>
      </div>
    </dl>
  );
}

export function ScanDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const desk = useDesk();
  const beep = useBeep();
  const form = useZodForm(codeForm, { defaultValues: { code: '' } });
  const [last, setLast] = useState<Line | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  const busy = useRef(false);

  // This component outlives the dialog, so what the last opening said would greet the next guest at the desk.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setLast(null);
  }

  const handle = useCallback(async (raw: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const done = await desk.scan(raw);
      setLast(done ? describe(done) : null);
    } finally {
      busy.current = false;
    }
  }, [desk]);

  const submit = async ({ code }: { code: string }) => {
    form.reset({ code: '' });
    await handle(code);
    form.setFocus('code');
  };

  useEffect(() => {
    if (open) setTimeout(() => form.setFocus('code'), 50);
  }, [open, form]);

  return (
    <Dialog open={open} onClose={onClose} size="lg" icon="qr-code" title="Quét mã QR check-in" subtitle="Đưa mã QR trên thư mời vào khung hình, hoặc nhập mã">
      <div className="space-y-4">
        <CodeScanner onCode={(raw) => void handle(raw)} fallback="Dùng máy quét USB/Bluetooth hoặc nhập mã bên dưới." />
        <div role="status" aria-live="polite">
          {last && (
            <Alert tone={last.tone}>
              <p className="text-lg font-semibold break-words">{last.text}</p>
              {last.guest && <GuestFacts guest={last.guest} hall={desk.hall} />}
            </Alert>
          )}
        </div>
        <Form form={form} onSubmit={submit} className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-56">
            <FormField label="Hoặc nhập / quét mã bằng máy quét" name="code" hint="Nhận mã QR, mã 6 ký tự in trên thẻ hoặc số điện thoại. Máy quét USB/Bluetooth gõ mã rồi Enter vào ô này.">
              <TextInput name="code" placeholder="Ví dụ: K7Q2ZX" autoComplete="off" />
            </FormField>
          </div>
          <Button type="submit" icon="check" loading={form.formState.isSubmitting}>Check-in</Button>
        </Form>
        <Switch checked={beep.enabled} onChange={beep.setEnabled} label="Âm báo và rung khi quét" description="Lưu theo thiết bị này" />
        <p className="rounded-control border border-line bg-surface-2 px-3 py-2 text-xs text-ink-muted">
          <strong className="text-ink">Thiết bị khuyên dùng:</strong> Máy quét mã vạch/QR 2D cắm cổng USB hoặc Bluetooth chế độ bàn phím HID (tự gửi Enter). Lưu ý tắt bộ gõ tiếng Việt (Unikey/EVKey về EN) khi dùng máy quét rời; camera trình duyệt cần chạy trên kết nối HTTPS.
        </p>
      </div>
    </Dialog>
  );
}
