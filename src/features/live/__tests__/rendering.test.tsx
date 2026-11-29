import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DutyStaffId, Email, EventId, GuestId, HHmm, IncidentId, Instant, IsoDate, SeatCode, Version } from '@/core/brand';
import type { CheckinCode } from '@/core/checkin-code';
import { renderUi, withAppContext } from '@/components/ui/__tests__/helpers';
import type { RosterEntry } from '@/features/guests';
import type { DutyStaff, Incident } from '../contract';
import { CarPassPrint } from '../components/car-pass-print';
import { LiveScreen } from '../components/live-screen';
import type { LiveScreenData, LiveTab } from '../domain/screen';
import { ZONES } from './harness';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => '/' }));
const dispatch = vi.fn();
vi.mock('@/core/commands/dispatch', () => ({ dispatch: (...a: unknown[]) => dispatch(...a) }));

const XSS = '<img src=x onerror="window.__pwned=1">';
const SCRIPT = '<script>window.__pwned=2</script>';
const EVENT = 'e0000000-0000-4000-8000-000000000001' as EventId;
const AT = '2026-12-15T01:00:00.000Z' as Instant;
let n = 0;
const guest = (over: Partial<RosterEntry> = {}): RosterEntry => ({
  id: `a0000000-0000-4000-8000-${String(++n).padStart(12, '0')}` as GuestId, eventId: EVENT, name: `Đại biểu ${n}`, group: 'DoanhNghiep', title: '', organization: 'Cơ quan',
  phone: '', email: null as Email | null, sendMethod: 'direct', inviteStatus: 'sent', rsvpStatus: 'confirmed', rsvpSource: 'manual', rsvpAt: null, substituteName: '',
  hasBanquet: false, notes: '', checkinCode: 'K7Q2ZX' as CheckinCode, masterContactId: null, version: 1 as Version, createdAt: AT, createdBy: null, updatedAt: AT,
  seatCode: null, checkedInAt: null, giftGivenAt: null, ...over,
});
const hostileGuest = guest({ name: `${XSS} Đại biểu`, organization: `${SCRIPT} Công ty`, title: XSS, phone: XSS, rsvpStatus: 'substituted', substituteName: XSS, group: 'DaiBieuTW', isVip: true, seatCode: 'C-01' as SeatCode, checkedInAt: AT });
const staff: DutyStaff = { id: 'd0000000-0000-4000-8000-000000000001' as DutyStaffId, eventId: EVENT, name: `${XSS} Cán bộ`, userId: null, department: 'Phòng Xúc tiến đầu tư', desk: 2, roleLabel: SCRIPT, checkedInAt: null, version: 1 as Version };
const incident: Incident = {
  id: 'c0000000-0000-4000-8000-000000000001' as IncidentId, eventId: EVENT, seq: 3, location: XSS, description: `${SCRIPT} Mất điện`, urgency: 'high', assignee: XSS,
  status: 'resolved', reportedAt: AT, resolvedAt: AT, resolutionNote: XSS, version: 1 as Version,
};

function data(roster: ReadonlyArray<RosterEntry>, over: Partial<LiveScreenData> = {}): LiveScreenData {
  return {
    event: { id: EVENT, name: `${XSS} Hội nghị`, eventDate: '2026-12-15' as IsoDate, eventTime: '08:30' as HHmm, location: XSS, targetGuests: 10 },
    roster,
    hall: { eventId: EVENT, templateId: null, zones: ZONES, version: 1 as Version },
    seats: roster.flatMap((g) => (g.seatCode ? [{ eventId: EVENT, seatCode: g.seatCode, guestId: g.id }] : [])),
    staff: [staff],
    incidents: [incident],
    requiredAt: '2026-12-14T23:30:00.000Z' as Instant,
    now: AT,
    can: { checkIn: true, manage: true, walkIn: true },
    ...over,
  };
}
const show = (d: LiveScreenData, tab: LiveTab) => renderUi(withAppContext(<LiveScreen data={d} tab={tab} />));

function expectNoMarkup(root: HTMLElement) {
  expect(root.querySelector('img, script')).toBeNull();
  expect(root.querySelectorAll('[onerror], [onclick]')).toHaveLength(0);
  expect((window as { __pwned?: number }).__pwned).toBeUndefined();
}

describe('live screens render guest, staff and incident text as text (m5 BUG-12, BUG-13, BUG-14)', () => {
  it.each(['checkin', 'duty', 'incidents', 'monitor'] as const)('%s', (tab) => {
    const { container } = show(data([hostileGuest]), tab);
    expectNoMarkup(container);
    expectNoMarkup(document.body);
    const expected = { checkin: `${XSS} Đại biểu`, duty: `${XSS} Cán bộ`, incidents: `${SCRIPT} Mất điện`, monitor: `${XSS} Đại biểu` }[tab];
    expect(screen.getAllByText(expected, { exact: false }).length).toBeGreaterThan(0);
  });

  it('the car pass prints names, titles and the event as text', () => {
    const { container } = renderUi(withAppContext(<CarPassPrint data={data([hostileGuest])} />));
    expectNoMarkup(container);
    expect(screen.getByText(`${XSS} Đại biểu`)).toBeInTheDocument();
  });
});

describe('seat monitor', () => {
  it('draws every seat of every hall zone, read-only, and says each state in words (m5 BUG-09, BUG-19, BUG-37)', () => {
    const waiting = guest({ name: 'Người chờ', seatCode: 'B-02' as SeatCode });
    show(data([hostileGuest, waiting]), 'monitor');
    for (const z of ZONES) expect(screen.getByRole('heading', { name: z.name })).toBeInTheDocument();
    const tiles = document.querySelectorAll('section[aria-labelledby^="live-zone-"] li');
    expect(tiles).toHaveLength(ZONES.reduce((s, z) => s + z.seatCount, 0));
    for (const t of tiles) expect(t.querySelector('button, a')).toBeNull();
    const b2 = [...tiles].find((t) => t.textContent?.startsWith('B-02'))!;
    expect(within(b2 as HTMLElement).getByText('Chờ')).toBeInTheDocument();
    expect(screen.queryByText(/phòng VIP/i)).toBeNull();
  });
});

describe('scan dialog words what the check-in did (review MED-1)', () => {
  async function scanIn(g: RosterEntry, checkIn: unknown) {
    dispatch.mockReset();
    dispatch.mockImplementation(async (id: string) => (id === 'live.scan' ? { ok: true, value: { kind: 'ok', guest: g } } : checkIn));
    const { user } = show(data([g]), 'checkin');
    await user.click(screen.getByRole('button', { name: 'Quét mã QR check-in' }));
    const dialog = await screen.findByRole('dialog', { name: /Quét mã QR check-in/ });
    await user.type(within(dialog).getByLabelText(/Hoặc nhập/), 'K7Q2ZX');
    await user.click(within(dialog).getByRole('button', { name: 'Check-in' }));
    return { user, dialog, status: () => dialog.querySelector<HTMLElement>('[aria-live="polite"]')! };
  }

  it('a declined guest the staff chose not to check in is not reported as done', async () => {
    const declined = guest({ name: 'Người báo vắng', rsvpStatus: 'declined' });
    const { user, status } = await scanIn(declined, undefined);
    await user.click(await screen.findByRole('button', { name: 'Không check-in' }));
    expect((await within(status()).findByText('Không check-in: Người báo vắng (đại biểu đã báo vắng)')).closest('[data-tone]')).toHaveAttribute('data-tone', 'blue');
    expect(status().textContent).not.toMatch(/Đã xử lý|Đã check-in/);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('a check-in the server did not record is reported as an error', async () => {
    const g = guest({ name: 'Khách lỗi mạng' });
    const { status } = await scanIn(g, { ok: false, kind: 'unavailable', message: 'Mất kết nối máy chủ.' });
    const line = await within(status()).findByText('Chưa check-in được: Khách lỗi mạng. Xem thông báo lỗi rồi thử lại.');
    expect(line.closest('[data-tone]')).toHaveAttribute('data-tone', 'red');
    expect(status().textContent).not.toMatch(/Đã xử lý/);
  });

  it('a recorded check-in says so', async () => {
    const g = guest({ name: 'Khách đúng giờ' });
    const { status } = await scanIn(g, { ok: true, value: { already: false, checkIn: { checkedInAt: AT } } });
    expect((await within(status()).findByText('Đã check-in: Khách đúng giờ')).closest('[data-tone]')).toHaveAttribute('data-tone', 'emerald');
  });
});

describe('scan dialog between openings', () => {
  it('opens empty: the last result of the previous opening is not shown for the next guest', async () => {
    const g = guest({ name: 'Khách lượt trước' });
    dispatch.mockReset();
    dispatch.mockImplementation(async (id: string) => (id === 'live.scan' ? { ok: true, value: { kind: 'ok', guest: g } } : { ok: true, value: { already: false, checkIn: { checkedInAt: AT } } }));
    const { user } = show(data([g]), 'checkin');
    await user.click(screen.getByRole('button', { name: 'Quét mã QR check-in' }));
    const dialog = await screen.findByRole('dialog', { name: /Quét mã QR check-in/ });
    await user.type(within(dialog).getByLabelText(/Hoặc nhập/), 'K7Q2ZX');
    await user.click(within(dialog).getByRole('button', { name: 'Check-in' }));
    expect(await within(dialog).findByText('Đã check-in: Khách lượt trước')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Quét mã QR check-in/ })).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Quét mã QR check-in' }));
    const again = await screen.findByRole('dialog', { name: /Quét mã QR check-in/ });
    expect(within(again).queryByText(/Khách lượt trước/)).toBeNull();
  });
});

describe('offline (decision 6, review LOW-4)', () => {
  it('says "Ngoại tuyến" and offers no write until the network is back', async () => {
    const onLine = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      dispatch.mockReset();
      const { user } = show(data([guest({ name: 'Khách chờ' })]), 'checkin');
      expect(screen.getByText(/Ngoại tuyến/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Quét mã QR check-in' })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: 'Thêm' }));
      for (const name of ['Khách phát sinh', 'Báo sự cố']) expect(await screen.findByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true');
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('button', { name: 'Check-in' })).toBeNull();
      onLine.mockReturnValue(true);
      act(() => window.dispatchEvent(new Event('online')));
      expect(await screen.findByRole('button', { name: 'Check-in' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Quét mã QR check-in' })).toBeEnabled();
      expect(screen.queryByText(/Ngoại tuyến/)).toBeNull();
      expect(dispatch).not.toHaveBeenCalled();
    } finally {
      onLine.mockRestore();
    }
  });
});

describe('offline with the scan dialog already open (review LOW-4)', () => {
  it('a scan answered before the network dropped is not checked in', async () => {
    const g = guest({ name: 'Khách quét khi mất mạng' });
    const onLine = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
    dispatch.mockReset();
    // The network drops while the scan is in flight: the answer arrives, the check-in that follows must not be sent.
    dispatch.mockImplementation(async (id: string) => {
      if (id !== 'live.scan') return { ok: true, value: { already: false, checkIn: { checkedInAt: AT } } };
      onLine.mockReturnValue(false);
      act(() => window.dispatchEvent(new Event('offline')));
      return { ok: true, value: { kind: 'ok', guest: g } };
    });
    const { user } = show(data([g]), 'checkin');
    await user.click(screen.getByRole('button', { name: 'Quét mã QR check-in' }));
    const dialog = await screen.findByRole('dialog', { name: /Quét mã QR check-in/ });
    try {
      await user.type(within(dialog).getByLabelText(/Hoặc nhập/), 'K7Q2ZX');
      await user.click(within(dialog).getByRole('button', { name: 'Check-in' }));
      expect(await within(dialog.querySelector<HTMLElement>('[aria-live="polite"]')!).findByText(/Chưa check-in được/)).toBeInTheDocument();
      expect(dispatch.mock.calls.map((c) => c[0])).toEqual(['live.scan']);
    } finally {
      onLine.mockRestore();
    }
  });
});

describe('scan dialog camera', () => {
  it('says the browser has no camera decoding when it opens, without a "Bật camera" button that cannot work', async () => {
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    try {
      const { user } = show(data([guest()]), 'checkin');
      await user.click(screen.getByRole('button', { name: 'Quét mã QR check-in' }));
      const dialog = await screen.findByRole('dialog', { name: /Quét mã QR check-in/ });
      expect(within(dialog).getByText(/chưa hỗ trợ quét mã bằng camera/)).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: 'Bật camera' })).toBeNull();
    } finally {
      delete (window as { isSecureContext?: boolean }).isSecureContext;
    }
  });
});

describe('check-in desk', () => {
  it('asks the decision-7 question before checking in a declined guest, and sends nothing when refused', async () => {
    dispatch.mockReset();
    const declined = guest({ name: 'Người báo vắng', rsvpStatus: 'declined' });
    const { user } = show(data([declined]), 'checkin');
    await user.click(screen.getByRole('button', { name: 'Check-in' }));
    expect(await screen.findByText('Đại biểu đã từ chối. Vẫn check-in?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Không check-in' }));
    expect(dispatch).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Check-in' }));
    dispatch.mockResolvedValueOnce({ ok: true, value: { already: false, checkIn: { checkedInAt: AT } } });
    await user.click(await screen.findByRole('button', { name: 'Vẫn check-in' }));
    expect(dispatch).toHaveBeenCalledWith('live.checkInDeclined', { eventId: EVENT, guestId: declined.id, desk: null });
  });

  it('a checked-in guest shows the time and offers no second check-in button', () => {
    show(data([hostileGuest]), 'checkin');
    expect(screen.queryByRole('button', { name: 'Check-in' })).toBeNull();
    expect(screen.getAllByText(/Đã đến/).length).toBeGreaterThan(0);
  });

  it('hides every write for an actor without the live permissions', async () => {
    const { user } = show(data([guest()], { can: { checkIn: false, manage: false, walkIn: false } }), 'checkin');
    for (const name of ['Check-in', 'Quét mã QR check-in', 'Khách phát sinh', 'Báo sự cố']) expect(screen.queryByRole('button', { name })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Thêm' }));
    expect(await screen.findByRole('menuitem', { name: 'In thẻ xe VIP' })).toBeInTheDocument();
    for (const name of ['Khách phát sinh', 'Báo sự cố']) expect(screen.queryByRole('menuitem', { name })).toBeNull();
  });

  it('shows one check-in figure against attending guests plus everyone already in, and no figures of other tabs', () => {
    const roster = [guest({ checkedInAt: AT }), guest(), guest({ rsvpStatus: 'declined' }), guest({ rsvpStatus: 'declined', checkedInAt: AT })];
    show(data(roster), 'checkin');
    const strip = screen.getByRole('region', { name: 'Số liệu check-in' });
    expect(within(strip).getByText('Đã check-in')).toBeInTheDocument();
    // 2 checked in of 3: the confirmed pair plus the declined guest who came; the other declined guest is not expected.
    expect(within(strip).getByText('/ 3')).toBeInTheDocument();
    expect(within(strip).getByText(/mục tiêu 10 khách/)).toBeInTheDocument();
    expect(screen.queryByText(/Cán bộ trực đã điểm danh/)).toBeNull();
  });

  it('the duty, incident and monitor tabs carry no check-in figures', () => {
    for (const tab of ['duty', 'incidents', 'monitor'] as const) {
      const { unmount } = show(data([guest()]), tab);
      expect(screen.queryByRole('region', { name: 'Số liệu check-in' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Quét mã QR check-in' })).toBeNull();
      unmount();
    }
  });
});

describe('scan result', () => {
  it('names the seat, its zone, the group and the banquet in large type', async () => {
    const g = guest({ name: 'Khách có ghế', group: 'DaiBieuTW', isVip: true, seatCode: 'B-02' as SeatCode, hasBanquet: true });
    dispatch.mockReset();
    dispatch.mockImplementation(async (id: string) => (id === 'live.scan' ? { ok: true, value: { kind: 'already', guest: g, at: AT } } : undefined));
    const { user } = show(data([g]), 'checkin');
    await user.click(screen.getByRole('button', { name: 'Quét mã QR check-in' }));
    const dialog = await screen.findByRole('dialog', { name: /Quét mã QR check-in/ });
    await user.type(within(dialog).getByLabelText(/Hoặc nhập/), 'K7Q2ZX');
    await user.click(within(dialog).getByRole('button', { name: 'Check-in' }));
    const status = dialog.querySelector<HTMLElement>('[aria-live="polite"]')!;
    expect(await within(status).findByText('Khách có ghế đã check-in từ trước')).toBeInTheDocument();
    expect(within(status).getByText('B-02')).toBeInTheDocument();
    expect(within(status).getByText(ZONES.find((z) => z.prefix === 'B-')!.name)).toBeInTheDocument();
    expect(within(status).getByText('VIP')).toBeInTheDocument();
    expect(within(status).getByText('Có')).toBeInTheDocument();
    expect(within(dialog).getByRole('switch', { name: /Âm báo/ })).toBeInTheDocument();
  });
});

describe('incident log', () => {
  const at = (minutesBefore: number) => new Date(Date.parse(AT) - minutesBefore * 60_000).toISOString() as Instant;
  const open: Incident = { ...incident, id: 'c0000000-0000-4000-8000-000000000002' as IncidentId, seq: 4, description: 'Mất micro', status: 'open', resolvedAt: null, resolutionNote: '', reportedAt: at(25) };
  const working: Incident = { ...open, id: 'c0000000-0000-4000-8000-000000000003' as IncidentId, seq: 5, description: 'Màn hình LED lỗi', status: 'in_progress' };

  it('offers the next step on each row and says how long ago it was reported', async () => {
    dispatch.mockReset();
    dispatch.mockResolvedValue({ ok: true, value: { ...open, status: 'in_progress' } });
    const { user } = show(data([], { incidents: [open, working] }), 'incidents');
    expect(screen.getAllByText('25 phút trước').length).toBeGreaterThan(0);
    const rows = screen.getAllByRole('row');
    const openRow = rows.find((r) => r.textContent?.includes('Mất micro'))!;
    const workingRow = rows.find((r) => r.textContent?.includes('Màn hình LED lỗi'))!;
    expect(within(workingRow).getByRole('button', { name: 'Đã xử lý xong' })).toBeInTheDocument();
    await user.click(within(openRow).getByRole('button', { name: 'Nhận xử lý' }));
    expect(dispatch).toHaveBeenCalledWith('live.setIncidentStatus', expect.objectContaining({ id: open.id, status: 'in_progress' }));
  });

  it('has one way to report, defaults to medium urgency and claims no dispatch it did not make', async () => {
    dispatch.mockReset();
    dispatch.mockResolvedValue({ ok: true, value: { ...open, seq: 7 } });
    const { user } = show(data([], { incidents: [] }), 'incidents');
    expect(screen.getAllByRole('button', { name: 'Báo sự cố' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Báo sự cố' }));
    const dialog = await screen.findByRole('dialog', { name: /Báo sự cố/ });
    expect(within(dialog).getByLabelText(/Mức độ nghiêm trọng/)).toHaveValue('medium');
    await user.type(within(dialog).getByLabelText(/Nội dung sự cố/), 'Mất micro');
    await user.click(within(dialog).getByRole('button', { name: 'Ghi nhận sự cố' }));
    expect(await screen.findByText('Đã ghi nhận sự cố SC-07')).toBeInTheDocument();
    expect(screen.queryByText(/phát lệnh điều phối/)).toBeNull();
  });
});

describe('seat monitor labels', () => {
  it('names a zone without the dangling prefix dash and counts arrivals per zone', () => {
    const seated = guest({ seatCode: 'B-02' as SeatCode, checkedInAt: AT });
    show(data([seated]), 'monitor');
    expect(screen.queryByText(/Khu [A-Z]- /)).toBeNull();
    expect(screen.queryByText(/^[A-Z]-$/)).toBeNull();
    expect(screen.getByRole('progressbar', { name: `${ZONES.find((z) => z.prefix === 'B-')!.name}: đã đến` })).toBeInTheDocument();
  });
});

describe('QR scanner hardware guidance', () => {
  it('shows expandable QR scanner setup guidance on the Check-in screen and inside the scan dialog', async () => {
    const { user } = show(data([guest()]), 'checkin');
    const toggle = screen.getByRole('button', { name: /Xem hướng dẫn thiết bị/ });
    expect(toggle).toBeInTheDocument();
    await user.click(toggle);
    expect(screen.getByText(/USB HID Keyboard Wedge/)).toBeInTheDocument();
    expect(screen.getByText(/Unikey \/ EVKey/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Quét mã QR check-in' }));
    const dialog = await screen.findByRole('dialog', { name: /Quét mã QR check-in/ });
    expect(within(dialog).getByText(/Thiết bị khuyên dùng:/)).toBeInTheDocument();
  });
});
