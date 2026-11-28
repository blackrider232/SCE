import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BoothId, BoothShiftId, EventId, GuestId, HallTemplateId, IsoDate, SeatCode, Version } from '@/core/brand';
import { renderUi, withAppContext } from '@/components/ui/__tests__/helpers';
import type { Booth, EventHall, HallTemplate } from '../contract';
import { AdminHalls } from '../components/admin-halls';
import { BoothsView } from '../components/booths-view';
import type { BoothsScreenData, SeatGuestView, SeatingScreenData } from '../components/screen-types';
import { SeatingView } from '../components/seating-view';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => '/' }));
const dispatch = vi.fn(async () => ({ ok: true, value: [] }));
vi.mock('@/core/commands/dispatch', () => ({ dispatch: (...a: unknown[]) => dispatch(...(a as [])) }));

const XSS = '<img src=x onerror="window.__pwned=1">';
const E = 'e0000000-0000-4000-8000-000000000001' as EventId;
const T = 'a0000000-0000-4000-8000-000000000001' as HallTemplateId;
const v1 = 1 as Version;
const g = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as GuestId;
const zones: EventHall['zones'] = [
  { key: 'A', name: `${XSS} Khu A`, prefix: 'A-', seatCount: 3, color: 'red', assignedGroup: 'VIP', vipZone: true },
  { key: 'B', name: 'Khu B', prefix: 'B-', seatCount: 4, color: 'blue', assignedGroup: 'all', vipZone: false },
];
const template: HallTemplate = { id: T, name: `${XSS} Hội trường`, location: XSS, description: XSS, zones, version: v1 };
const guests: SeatGuestView[] = [
  { id: g(1), name: `${XSS} Nguyễn Văn A`, title: '', organization: "x');alert(1);//", group: 'DaiBieuTW', isVip: true, rsvpStatus: 'confirmed' },
  { id: g(2), name: 'Trần Thị B', title: '', organization: 'Sở X', group: 'DaiBieuHaNoi', isVip: false, rsvpStatus: 'confirmed' },
  { id: g(3), name: 'Lê Văn Vắng', title: '', organization: '', group: 'BaoChi', isVip: false, rsvpStatus: 'declined' },
];

function seating(over: Partial<SeatingScreenData> = {}): SeatingScreenData {
  return {
    event: { id: E, name: 'Hội nghị', eventDate: '2026-12-15' as IsoDate },
    hall: { eventId: E, templateId: T, zones, version: v1 },
    templates: [template],
    seats: [{ eventId: E, seatCode: 'A-01' as SeatCode, guestId: g(1) }, { eventId: E, seatCode: 'Z-07' as SeatCode, guestId: g(2) }],
    guests: { ready: true, value: guests },
    canWrite: true,
    canAdminHalls: false,
    today: '2026-11-04' as IsoDate,
    ...over,
  };
}

const assertInert = (root: HTMLElement) => {
  expect(root.querySelector('img, script')).toBeNull();
  expect(root.querySelectorAll('[onerror], [onclick]')).toHaveLength(0);
  expect((window as { __pwned?: number }).__pwned).toBeUndefined();
};

describe('seating chart', () => {
  it('renders hall, zone and guest names as text, never markup (m4b BUG-07, BUG-08)', () => {
    const { container } = renderUi(withAppContext(<SeatingView data={seating()} />));
    expect(screen.getByRole('button', { name: `Ghế A-01: ${XSS} Nguyễn Văn A (x');alert(1);//). Bấm để thay đổi` })).toBeInTheDocument();
    expect(screen.getAllByText(`${XSS} Khu A`).length).toBeGreaterThan(0);
    assertInert(container);
  });

  it('counts only seats the hall has, and offers to release the orphan (m4b §3.1, BUG-05)', () => {
    renderUi(withAppContext(<SeatingView data={seating()} />));
    expect(screen.getByText('1/7 ghế đã xếp')).toBeInTheDocument();
    expect(screen.getByText('1 chỗ đã xếp không còn trong sơ đồ hội trường')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Giải phóng các ghế này' })).toBeInTheDocument();
  });

  it('opens the seat dialog from a seat button and never offers a declined guest (m4b BUG-30, BUG-33)', async () => {
    const { user } = renderUi(withAppContext(<SeatingView data={seating({ seats: [] })} />));
    await user.click(screen.getByRole('button', { name: 'Ghế trống B-02. Bấm để xếp đại biểu' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xếp chỗ ngồi ghế B-02' });
    await user.click(within(dialog).getByRole('combobox', { name: /Chọn đại biểu từ danh sách/ }));
    await user.keyboard('{ArrowDown}');
    // The suggestions are portalled out of the dialog body, so a scrolling dialog never clips them.
    const options = await within(await screen.findByRole('listbox')).findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([expect.stringContaining('Nguyễn Văn A'), expect.stringContaining('Trần Thị B')]);
    expect(within(dialog).getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
  });

  it('counts the unseated guests on the same basis as the list it shows (attending and not answered, never declined)', () => {
    const pending: SeatGuestView = { id: g(4), name: 'Phạm Chưa Trả Lời', title: '', organization: '', group: 'DoanhNghiep', isVip: false, rsvpStatus: 'pending' };
    renderUi(withAppContext(<SeatingView data={seating({ seats: [], guests: { ready: true, value: [...guests, pending] } })} />));
    expect(screen.getByText('3 đại biểu chưa có ghế: 2 tham dự, 1 chưa phản hồi')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Xếp chỗ' })).toHaveLength(3);
    expect(screen.getByRole('option', { name: 'Chưa xếp chỗ (3)' })).toBeInTheDocument();
  });

  it('says the guest list is not ready instead of showing an empty or seated-by-nobody chart', () => {
    renderUi(withAppContext(<SeatingView data={seating({ guests: { ready: false } })} />));
    expect(screen.getByText('Danh sách khách mời chưa sẵn sàng')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ghế A-01: đã xếp' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tự động xếp chỗ' })).toBeDisabled();
    expect(screen.queryByRole('heading', { name: 'Tìm đại biểu' })).toBeNull();
  });

  it('names a hall whose template was deleted instead of borrowing another hall (m4b BUG-11, BUG-12)', () => {
    renderUi(withAppContext(<SeatingView data={seating({ hall: { eventId: E, templateId: null, zones, version: v1 } })} />));
    expect(screen.getByRole('heading', { name: 'Hội trường riêng của sự kiện (mẫu gốc không còn trong danh mục)' })).toBeInTheDocument();
    expect(screen.getByText('Chưa cập nhật địa điểm • Tổng 7 ghế (2 khu)')).toBeInTheDocument();
  });

  it('a reader without write sees no assign controls', () => {
    renderUi(withAppContext(<SeatingView data={seating({ canWrite: false })} />));
    expect(screen.queryByRole('button', { name: 'Tự động xếp chỗ' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ghế trống A-02' })).toBeDisabled();
  });

  it('shows un-partitioned alert, 2-floor filter, and stage equipment fixtures when configured', async () => {
    const twoFloorZones: EventHall['zones'] = [
      { key: 'A', name: 'Khu A T1', prefix: 'A-', seatCount: 4, color: 'slate', assignedGroup: 'all', vipZone: false, floor: 1 },
      { key: 'J', name: 'Khu J T2', prefix: 'J-', seatCount: 4, color: 'slate', assignedGroup: 'all', vipZone: false, floor: 2 },
    ];
    const layoutConfig = {
      floors: [{ level: 1, name: 'Tầng 1 (Sàn chính)' }, { level: 2, name: 'Tầng 2 (Ban công)' }],
      fixtures: [
        { id: 'f1', type: 'led' as const, label: 'Màn LED chính', position: 'stage_center' as const, floor: 1 },
        { id: 'f2', type: 'standee' as const, label: 'Standee chào mừng', position: 'foyer' as const, floor: 1 },
      ],
    };
    const { container, user } = renderUi(withAppContext(<SeatingView data={seating({ hall: { eventId: E, templateId: T, zones: twoFloorZones, layoutConfig, version: v1 }, seats: [] })} />));
    expect(screen.getByText('Chưa phân chia khu vực đại biểu')).toBeInTheDocument();
    expect(screen.getByText('Màn LED chính')).toBeInTheDocument();
    expect(screen.getByText('Standee chào mừng')).toBeInTheDocument();
    expect(container.querySelector('[data-floor-divider="true"]')).not.toBeNull();
    expect(screen.getByTitle('Màn LED chính')).toBeInTheDocument();
    expect(container.querySelector('[title*="kéo thả"]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Tầng 2 (Ban công) (4)' }));
    expect(container.querySelector('[data-floor-divider="true"]')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Khu A T1' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Khu J T2' })).toBeInTheDocument();
  });

  it('switches cleanly between Xếp đại biểu, Tô phân khu and Thiết bị & Vẽ nền modes', async () => {
    const { user } = renderUi(withAppContext(<SeatingView data={seating({ seats: [] })} />));
    await user.click(screen.getByRole('tab', { name: 'Tô phân khu' }));
    expect(screen.getByRole('heading', { name: 'Tổng quan phân khu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xóa phân khu' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Thiết bị & Vẽ nền' }));
    expect(screen.getByRole('heading', { name: 'Thiết bị & Vẽ nền sự kiện' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Backdrop' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Màn LED' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Màn phụ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Loa' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Standee' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hình chữ nhật' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hình tròn' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Text box' })).toBeInTheDocument();
  });

  it('lets an officer partition delegate zones, add fixtures and draw background shapes saved strictly to this event via updateEventZones', async () => {
    dispatch.mockClear();
    const { user } = renderUi(withAppContext(<SeatingView data={seating({ seats: [] })} />));

    await user.click(screen.getByRole('tab', { name: 'Tô phân khu' }));
    const paintSidebar = screen.getByRole('heading', { name: 'Tổng quan phân khu' }).closest('section')!;
    await user.click(within(paintSidebar).getByRole('button', { name: 'Khu B' }));

    await user.click(screen.getByRole('tab', { name: 'Thiết bị & Vẽ nền' }));
    await user.click(screen.getByRole('button', { name: 'Loa' }));
    await user.click(screen.getByRole('button', { name: 'Hình chữ nhật' }));
    const textInput = screen.getByLabelText('Nội dung chữ');
    await user.clear(textInput);
    await user.type(textInput, 'Sân khấu riêng');

    await user.click(screen.getAllByRole('button', { name: 'Lưu sơ đồ sự kiện' })[0]!);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(
      'venue.updateEventZones',
      expect.objectContaining({
        eventId: E,
        releaseOrphans: false,
        layoutConfig: expect.objectContaining({
          seatGroups: { 'B-01': 'VIP', 'B-02': 'VIP', 'B-03': 'VIP', 'B-04': 'VIP' },
          fixtures: expect.arrayContaining([expect.objectContaining({ type: 'speaker' })]),
          shapes: expect.arrayContaining([expect.objectContaining({ kind: 'rect', text: 'Sân khấu riêng' })]),
        }),
      }),
    );
  });
});

describe('booths', () => {
  const booth = (code: string, over: Partial<Booth> = {}): Booth => ({
    id: `b0000000-0000-4000-8000-0000000000${code.slice(-2)}` as BoothId, eventId: E, code, size: '01 gian tiêu chuẩn (9m²)', company: `${XSS} Công ty`,
    products: XSS, subsidyPercent: 50, status: 'confirmed', contact: XSS, staff: XSS, version: v1, ...over,
  });
  const data = (over: Partial<BoothsScreenData> = {}): BoothsScreenData => ({
    event: { id: E, name: 'Hội chợ', eventDate: '2026-12-15' as IsoDate },
    booths: [booth('B02'), booth('A10', { status: 'available', company: '' }), booth('A02', { status: 'reviewing' })],
    shifts: [{ id: 'c0000000-0000-4000-8000-000000000001' as BoothShiftId, eventId: E, shiftDate: '2026-11-04' as IsoDate, shiftLabel: XSS, officerName: XSS, officerUserId: null, department: 'Phòng Phát triển doanh nghiệp', phone: '', zone: '', version: v1 }],
    canWrite: true,
    today: '2026-11-04' as IsoDate,
    ...over,
  });

  it('renders company and booth names as text on every sub-tab (m4b BUG-07)', () => {
    for (const tab of ['floorplan', 'list', 'schedule'] as const) {
      const { container, unmount } = renderUi(withAppContext(<BoothsView data={data()} tab={tab} />));
      assertInert(container);
      unmount();
    }
  });

  it('lays the floorplan out by row in code order, with a visible status word (m4b BUG-30, BUG-36)', () => {
    renderUi(withAppContext(<BoothsView data={data()} tab="floorplan" />));
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Dãy A', 'Dãy B']);
    const rowA = screen.getByRole('heading', { name: 'Dãy A' }).closest('section')!;
    expect(within(rowA).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      `Gian A02: ${XSS} Công ty, Đang thẩm định, Hỗ trợ 50%. Bấm để chỉnh sửa`,
      'Gian A10: chưa có doanh nghiệp, Còn trống, Hỗ trợ 50%. Bấm để chỉnh sửa',
    ]);
  });

  it('shows the real KPIs: 1 of 3 filled, nothing invented (m4b BUG-18)', () => {
    renderUi(withAppContext(<BoothsView data={data({ shifts: [] })} tab="floorplan" />));
    expect(screen.getByText('Còn trống: 1 • Đang thẩm định: 1')).toBeInTheDocument();
    expect(screen.getByText('0 ca trực')).toBeInTheDocument();
    // Subsidies are counted over the booths that have a company, and the figure says so.
    expect(screen.getByText('Trên 2 gian đã có doanh nghiệp • 100%: 0 • 50%: 2 • Tự túc: 0')).toBeInTheDocument();
  });

  it('shows the figures on the floor plan only, not on the list or schedule tabs', () => {
    for (const tab of ['list', 'schedule'] as const) {
      const { unmount } = renderUi(withAppContext(<BoothsView data={data()} tab={tab} />));
      expect(screen.queryByRole('region', { name: 'Số liệu gian hàng' })).toBeNull();
      unmount();
    }
  });

  it('searches the list without diacritics and says when nothing matches (m4b BUG-26)', async () => {
    const { user } = renderUi(withAppContext(<BoothsView data={data({ booths: [booth('A01', { company: 'Gốm Bát Tràng' }), booth('A02', { company: 'Lụa Vạn Phúc' })] })} tab="list" />));
    await user.type(screen.getByRole('searchbox'), 'bat trang');
    expect(screen.getByText('Gốm Bát Tràng')).toBeInTheDocument();
    expect(screen.queryByText('Lụa Vạn Phúc')).toBeNull();
    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'khong co');
    expect(screen.getByText('Chưa có gian hàng nào phù hợp với điều kiện tìm kiếm.')).toBeInTheDocument();
  });
});

describe('admin halls', () => {
  it('renders pure white cinema background cleanly and computes capacity and usage (m4b BUG-14, BUG-15)', () => {
    const { container } = renderUi(withAppContext(<AdminHalls templates={[template]} usage={{ [T]: 2 }} />));
    assertInert(container);
    expect(container.querySelector('#hall-dot-grid')).toBeNull();
    expect(screen.queryByText('SÂN KHẤU CHÍNH')).toBeNull();
    expect(screen.getByText('7 ghế')).toBeInTheDocument();
    expect(screen.getByText('2 sự kiện')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chỉnh sửa' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm hội trường' })).toBeInTheDocument();
  });

  it('opens right-hand studio panel on edit, adds/renames/rotates/moves equipment, and saves via updateHallTemplate', async () => {
    dispatch.mockClear();
    const { user } = renderUi(withAppContext(<AdminHalls templates={[template]} usage={{ [T]: 0 }} />));

    await user.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));
    expect(screen.getByText('Công cụ thiết kế hội trường')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm 1 ghế' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Loa' }));
    const labelInput = screen.getByLabelText('Tên thiết bị');
    await user.clear(labelInput);
    await user.type(labelInput, 'Loa Line Array Trái');
    await user.click(screen.getByRole('button', { name: '+90°' }));
    await user.click(screen.getByRole('button', { name: 'Dịch thiết bị sang phải' }));

    await user.click(screen.getByRole('button', { name: 'Lưu hội trường' }));
    expect(dispatch).toHaveBeenCalledWith(
      'venue.updateHallTemplate',
      expect.objectContaining({
        id: T,
        draft: expect.objectContaining({
          layoutConfig: expect.objectContaining({
            fixtures: expect.arrayContaining([
              expect.objectContaining({
                type: 'speaker',
                label: 'Loa Line Array Trái',
                rotation: 90,
                x: 222,
              }),
            ]),
          }),
        }),
      }),
    );
  });

  it('supports drawing and customizing background rect, circle, and text box shapes on pure white canvas', async () => {
    dispatch.mockClear();
    const { user } = renderUi(withAppContext(<AdminHalls templates={[template]} usage={{ [T]: 0 }} />));

    await user.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));
    expect(screen.getByRole('button', { name: 'Hình chữ nhật' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hình tròn' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Text box' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Hình tròn' }));
    const textInput = screen.getByLabelText('Nội dung chữ');
    await user.clear(textInput);
    await user.type(textInput, 'Bàn đón tiếp');
    await user.click(screen.getByRole('button', { name: 'Vàng cam' }));
    await user.click(screen.getByRole('checkbox', { name: 'Viền nét đứt' }));
    await user.click(screen.getByRole('button', { name: '+45°' }));

    await user.click(screen.getByRole('button', { name: 'Text box' }));
    const tbInput = screen.getByLabelText('Nội dung chữ');
    await user.clear(tbInput);
    await user.type(tbInput, 'Khu vực Lãnh đạo');

    await user.click(screen.getByRole('button', { name: 'Lưu hội trường' }));
    expect(dispatch).toHaveBeenCalledWith(
      'venue.updateHallTemplate',
      expect.objectContaining({
        id: T,
        draft: expect.objectContaining({
          layoutConfig: expect.objectContaining({
            shapes: expect.arrayContaining([
              expect.objectContaining({ kind: 'circle', text: 'Bàn đón tiếp', tone: 'amber', dashed: true, rotation: 45 }),
              expect.objectContaining({ kind: 'text', text: 'Khu vực Lãnh đạo', tone: 'none' }),
            ]),
          }),
        }),
      }),
    );
  });

  it('quick-generates a new rectangular cinema hall directly into edit mode and saves via createHallTemplate', async () => {
    dispatch.mockClear();
    const { user } = renderUi(withAppContext(<AdminHalls templates={[template]} usage={{ [T]: 0 }} />));

    await user.click(screen.getByRole('button', { name: 'Thêm hội trường' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm hội trường mẫu mới' });
    await user.type(within(dialog).getByLabelText(/Tên hội trường/), 'Hội trường Nhà khách TP');
    await user.click(within(dialog).getByRole('button', { name: 'Tạo sơ đồ rạp chiếu phim' }));

    expect(screen.getByText('Công cụ thiết kế hội trường')).toBeInTheDocument();
    expect(screen.getByLabelText(/Tên hội trường/)).toHaveValue('Hội trường Nhà khách TP');

    await user.click(screen.getByRole('button', { name: 'Lưu hội trường' }));
    expect(dispatch).toHaveBeenCalledWith(
      'venue.createHallTemplate',
      expect.objectContaining({
        draft: expect.objectContaining({
          name: 'Hội trường Nhà khách TP',
        }),
      }),
    );
  });
});
