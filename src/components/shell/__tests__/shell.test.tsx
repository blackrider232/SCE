import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSubTabCount } from '@/components/ui';
import { prefStorage, renderUi } from '@/components/ui/__tests__/helpers';
import { AppShell, EventSubTabs, type ShellSlots } from '../app-shell';
import { EventPicker } from '../event-picker';
import { resolveApps } from '../apps';
import { IdleGuard } from '../idle-guard';
import type { ShellModel } from '../nav-model';
import { findTargets } from '../quick-find';

const nav = vi.hoisted(() => ({ path: '/events/e1/seating' }));
const clearUndo = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/core/commands', () => ({
  clearUndo,
  useUndo: () => ({ canUndo: true, canRedo: false, undoLabel: 'Sửa khách', redoLabel: null, undo: vi.fn(), redo: vi.fn() }),
}));

const MODEL: ShellModel = {
  brand: { title: 'SỰ KIỆN SCE', subtitle: 'Trung tâm XTĐT Hà Nội' },
  user: { name: 'Nguyễn Văn An', roleLabel: 'Chuyên viên', department: 'Phòng Xúc tiến đầu tư' },
  main: [
    { id: 'events', label: 'Tiến độ', icon: 'calendar-check', accent: 'blue', href: { kind: 'static', path: '/events' }, header: { title: 'Tiến độ', subtitle: 'Theo dõi sự kiện' }, subTabs: [] },
    {
      id: 'guests', label: 'Khách mời & Chỗ ngồi', icon: 'users', accent: 'amber', href: { kind: 'event', segment: 'guests' },
      header: { title: 'Khách mời & Chỗ ngồi', subtitle: 'Danh sách và sơ đồ' },
      subTabs: [
        { id: 'list', label: 'Danh sách', href: { kind: 'event', segment: 'guests' } },
        { id: 'seating', label: 'Sơ đồ chỗ ngồi', href: { kind: 'event', segment: 'seating' } },
      ],
    },
  ],
  admin: [{ id: 'settings', label: 'Cài đặt', icon: 'settings', accent: 'slate', href: { kind: 'static', path: '/admin/settings' }, header: { title: 'Cài đặt', subtitle: '' }, subTabs: [] }],
};
const SLOTS: ShellSlots = {
  navBadges: { guests: <span>12 khách</span> },
  topBarBadges: { guests: <span>Báo cáo hôm nay</span> },
  headerActions: [<button key="new">Tạo sự kiện mới</button>],
};

function mount() {
  return renderUi(<AppShell model={MODEL} slots={SLOTS}><p>Nội dung trang</p></AppShell>);
}

describe('AppShell', () => {
  beforeEach(() => {
    nav.path = '/events/e1/seating';
    prefStorage().clear();
  });

  it('builds the open app\'s sidebar from the model: its groups, resolved links, current page, badges', () => {
    mount();
    const sidebar = screen.getByRole('complementary', { name: 'Thanh bên' });
    // Inside an event the rail holds only that event's entries, under the way back and the event search.
    expect(within(sidebar).getByText('Khách và chỗ ngồi')).toBeInTheDocument();
    expect(within(sidebar).queryByText('Nghiệp vụ')).not.toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: 'Tất cả sự kiện' })).toHaveAttribute('href', '/events');
    expect(within(sidebar).getByRole('button', { name: 'Chuyển sự kiện' })).toBeInTheDocument();
    // Cài đặt belongs to the system app, not to the events app the page is in.
    expect(within(sidebar).queryByRole('link', { name: /Cài đặt/ })).not.toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /Về trang chủ/ })).toHaveAttribute('href', '/');
    const guests = within(sidebar).getByRole('link', { name: /Khách mời & Chỗ ngồi/ });
    expect(guests).toHaveAttribute('href', '/events/e1/guests');
    expect(guests).toHaveAttribute('aria-current', 'page');
    // The list entry is outside the event rail.
    expect(within(sidebar).queryByRole('link', { name: /Tiến độ/ })).not.toBeInTheDocument();
    expect(within(sidebar).getByText('12 khách')).toBeInTheDocument();
  });

  it('outside an event the rail lists the entries that work across events, not the event\'s own', () => {
    nav.path = '/events';
    mount();
    const sidebar = screen.getByRole('complementary', { name: 'Thanh bên' });
    expect(within(sidebar).getByText('Nghiệp vụ')).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: /Tiến độ/ })).toHaveAttribute('aria-current', 'page');
    expect(within(sidebar).queryByRole('link', { name: /Khách mời & Chỗ ngồi/ })).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('button', { name: 'Chuyển sự kiện' })).not.toBeInTheDocument();
  });

  it('shows the header, top-bar badge and header actions of the active entry', () => {
    mount();
    expect(screen.getByRole('heading', { level: 1, name: 'Khách mời & Chỗ ngồi' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Đường dẫn' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Ứng dụng' })).getByRole('link', { name: 'Sự kiện' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('Báo cáo hôm nay')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo sự kiện mới' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent('Nội dung trang');
  });

  it('on an event page puts the sub-tabs under the event header and the event name in the masthead', async () => {
    renderUi(
      <AppShell model={MODEL} slots={SLOTS}>
        <h2>Tiêu đề sự kiện</h2>
        <EventSubTabs eventName="Hội nghị XTĐT 2026" />
      </AppShell>,
    );
    const tabs = screen.getByRole('navigation', { name: 'Phân mục Khách mời & Chỗ ngồi' });
    expect(screen.getByRole('main')).toContainElement(tabs);
    expect(screen.getByText('Tiêu đề sự kiện').compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole('navigation', { name: /^Phân mục/ })).toHaveLength(1);
    expect(within(tabs).getByRole('link', { name: 'Sơ đồ chỗ ngồi' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: 'Danh sách' })).toHaveAttribute('href', '/events/e1/guests');
    await waitFor(() => expect(screen.getByRole('banner')).toHaveTextContent('Hội nghị XTĐT 2026'));
  });

  it('shows the count a page gives its sub-tab, as text for screen readers too, and drops it with the page', () => {
    function Counted({ value }: { value: number | string }) {
      useSubTabCount('seating', value);
      return <><EventSubTabs eventName="Hội nghị" /><p>Trang có số đếm</p></>;
    }
    const view = renderUi(<AppShell model={MODEL} slots={SLOTS}><Counted value="4/10" /></AppShell>);
    const tabs = screen.getByRole('navigation', { name: 'Phân mục Khách mời & Chỗ ngồi' });
    expect(within(tabs).getByRole('link', { name: 'Sơ đồ chỗ ngồi, 4/10 mục' })).toBeInTheDocument();
    expect(within(tabs).getByRole('link', { name: 'Danh sách' })).toBeInTheDocument();
    view.unmount();
    renderUi(<AppShell model={MODEL} slots={SLOTS}><EventSubTabs eventName="Hội nghị" /></AppShell>);
    expect(screen.getByRole('link', { name: 'Sơ đồ chỗ ngồi' })).toBeInTheDocument();
  });

  it('renders exactly one main and one h1', () => {
    mount();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('keeps event-scoped entries out of the rail until an event is open, but the search still reaches them via /go/<nav>', () => {
    nav.path = '/events';
    mount();
    const sidebar = screen.getByRole('complementary', { name: 'Thanh bên' });
    expect(within(sidebar).queryByRole('link', { name: /Khách mời & Chỗ ngồi/ })).not.toBeInTheDocument();
    const guests = findTargets(resolveApps(MODEL), null).find((t) => t.id === 'guests');
    expect(guests?.href).toBe('/go/guests');
    expect(findTargets(resolveApps(MODEL), 'e1').find((t) => t.id === 'guests')?.href).toBe('/events/e1/guests');
  });

  it('collapses the sidebar and remembers it', async () => {
    const { user } = mount();
    await user.click(screen.getByRole('button', { name: 'Thu gọn thanh bên' }));
    expect(screen.getByRole('button', { name: 'Mở rộng thanh bên' })).toHaveAttribute('aria-expanded', 'false');
    expect(prefStorage().getItem('sce_sidebar_collapsed')).toBe('1');
    // Collapsed, an entry keeps its name for assistive technology and the event rail keeps its way back and search.
    expect(screen.getByRole('link', { name: 'Khách mời & Chỗ ngồi' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tất cả sự kiện' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chuyển sự kiện' })).toBeInTheDocument();
  });

  it('opens the phone drawer as a modal, closes on Esc and returns focus to the menu button', async () => {
    const { user } = mount();
    const opener = screen.getByRole('button', { name: 'Mở menu' });
    await user.click(opener);
    const drawer = screen.getByRole('dialog', { name: 'Menu điều hướng' });
    expect(drawer).toHaveAttribute('aria-modal', 'true');
    expect(within(drawer).getByRole('link', { name: /Khách mời & Chỗ ngồi/ })).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Chuyển sự kiện' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Menu điều hướng' })).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('shows "Ngoại tuyến" while the browser is offline', () => {
    mount();
    expect(screen.queryByText('Ngoại tuyến')).not.toBeInTheDocument();
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => { window.dispatchEvent(new Event('offline')); });
    expect(screen.getByText('Ngoại tuyến')).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('offers undo with its label, and sign-out in the account menu', async () => {
    const { user } = mount();
    expect(screen.getByRole('button', { name: 'Hoàn tác: Sửa khách' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Làm lại' })).toBeDisabled();
    const account = screen.getByRole('button', { name: 'Tài khoản: Nguyễn Văn An' });
    await user.click(account);
    expect(account).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Chuyên viên · Phòng Xúc tiến đầu tư')).toBeInTheDocument();
    const signOut = screen.getByRole('button', { name: 'Đăng xuất' }) as HTMLButtonElement;
    expect(signOut.form).toHaveAttribute('action', '/auth/signout');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Đăng xuất' })).not.toBeInTheDocument();
    expect(account).toHaveFocus();
  });

  it('clears the undo history when the sign-out form submits', () => {
    const { container } = mount();
    const form = container.ownerDocument.querySelector<HTMLFormElement>('form[action="/auth/signout"]')!;
    form.addEventListener('submit', (e) => e.preventDefault());
    fireEvent.submit(form);
    expect(clearUndo).toHaveBeenCalledOnce();
  });

  it('shows the two apps as top-bar tabs, the open one marked, and no extra launcher', () => {
    mount();
    const tabs = screen.getByRole('navigation', { name: 'Ứng dụng' });
    expect(within(tabs).getByRole('link', { name: 'Sự kiện' })).toHaveAttribute('aria-current', 'true');
    expect(within(tabs).getByRole('link', { name: 'Quản trị' })).toHaveAttribute('href', '/admin/settings');
    expect(within(tabs).getAllByRole('link')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Tất cả ứng dụng' })).not.toBeInTheDocument();
  });

  it('renders the home screen as the hero, without an app sidebar', () => {
    nav.path = '/';
    mount();
    expect(screen.queryByRole('complementary', { name: 'Thanh bên' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /^Chào mừng bạn đến với/ })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Tìm chức năng' })).toBeInTheDocument();
    const hero = screen.getByRole('region', { name: /^Chào mừng bạn đến với/ });
    expect(within(hero).getAllByRole('link').map((l) => l.textContent)).toEqual(['Quản lý sự kiện', 'Quản trị hệ thống']);
    // No app is planned right now, so the hero has no "sắp có" tile.
    expect(within(hero).queryByRole('button', { name: /sắp có$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hoàn tác/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Ứng dụng' })).getByRole('link', { name: 'Trang chủ' })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the bar free of the function search while it is hidden', () => {
    nav.path = '/events/e1/seating';
    mount();
    expect(screen.queryByRole('combobox', { name: 'Tìm chức năng' })).not.toBeInTheDocument();
  });

  it('finds functions by a part of their name, without tone marks', async () => {
    nav.path = '/';
    const { user } = mount();
    const box = screen.getAllByRole('combobox', { name: 'Tìm chức năng' })[0]!;
    await user.type(box, 'khach');
    const list = screen.getByRole('listbox', { name: 'Kết quả tìm chức năng' });
    expect(within(list).getByRole('link', { name: /Khách mời & Chỗ ngồi/ })).toHaveAttribute('href', '/go/guests');
    expect(within(list).queryByRole('link', { name: /Cài đặt/ })).not.toBeInTheDocument();
  });

  it('never imports a feature: only load-shell reads the slots record', () => {
    const dir = resolve(process.cwd(), 'src/components/shell');
    const offenders = readdirSync(dir)
      .filter((f) => /\.tsx?$/.test(f))
      .filter((f) => (f !== 'load-shell.tsx' ? /@\/features\//.test(readFileSync(join(dir, f), 'utf8')) : /from '@\/features\/(?!registry-slots')/.test(readFileSync(join(dir, f), 'utf8'))));
    expect(offenders).toEqual([]);
  });
});

describe('IdleGuard', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: false }));
  afterEach(() => vi.useRealTimers());

  it('warns at the warning time, continues on request, and signs out at the deadline', async () => {
    const onSignOut = vi.fn();
    renderUi(<IdleGuard onSignOut={onSignOut} warnAfterMs={28_000} signOutAfterMs={30_000} />);
    act(() => { vi.advanceTimersByTime(27_000); });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2_000); });
    const dialog = screen.getByRole('alertdialog', { name: 'Phiên làm việc sắp hết hạn' });
    expect(dialog).toHaveTextContent('0:01');
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục làm việc' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(27_000); });
    expect(onSignOut).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(4_000); });
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('activity before the warning postpones it', () => {
    const onSignOut = vi.fn();
    renderUi(<IdleGuard onSignOut={onSignOut} warnAfterMs={28_000} signOutAfterMs={30_000} />);
    act(() => { vi.advanceTimersByTime(20_000); });
    act(() => { window.dispatchEvent(new Event('pointerdown')); });
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onSignOut).not.toHaveBeenCalled();
  });
});

const PICKABLE = [
  { id: 'e1', name: 'Hội nghị XTĐT 2026', date: '2099-12-15', dateLabel: '15/12/2099', department: 'P. XTĐT', location: 'Melia' },
  { id: 'e2', name: 'Hội chợ Thu 2026', date: '2099-10-20', dateLabel: '20/10/2099', department: 'P. PTDN', location: 'Cung Triển lãm' },
  { id: 'e3', name: 'Tọa đàm Tokyo 2025', date: '2025-03-10', dateLabel: '10/03/2025', department: 'P. TVDN', location: 'Sở KH&ĐT' },
];

describe('EventPicker', () => {
  beforeEach(() => {
    nav.path = '/events/e1/seating';
    prefStorage().clear();
    push.mockClear();
  });
  const mountPicker = () => renderUi(<AppShell model={MODEL} slots={SLOTS}><EventPicker events={PICKABLE} currentId="e1" /></AppShell>);

  it('opens from the sidebar button and links every event to the same area', async () => {
    const { user } = mountPicker();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(within(screen.getByRole('complementary', { name: 'Thanh bên' })).getByRole('button', { name: 'Chuyển sự kiện' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chuyển sự kiện' });
    expect(within(dialog).getByRole('option', { name: /Hội chợ Thu 2026/ })).toHaveAttribute('href', '/events/e2/seating');
    expect(within(dialog).getByRole('option', { name: /Hội nghị XTĐT 2026/ })).toHaveTextContent('đang xem');
  });

  it('opens on Ctrl K, finds an event without tone marks and opens it with Enter', async () => {
    const { user } = mountPicker();
    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Chuyển sự kiện' });
    await user.type(within(dialog).getByRole('combobox', { name: 'Tìm sự kiện' }), 'toa dam');
    expect(within(dialog).getAllByRole('option')).toHaveLength(1);
    await user.keyboard('{Enter}');
    expect(push).toHaveBeenCalledWith('/events/e3/seating');
  });

  it('pins an event so it is listed under Đã ghim and stays after a reload', async () => {
    const { user, unmount } = mountPicker();
    await user.keyboard('{Control>}k{/Control}');
    await user.click(await screen.findByRole('button', { name: 'Ghim "Hội chợ Thu 2026"' }));
    expect(screen.getByText('Đã ghim')).toBeInTheDocument();
    unmount();
    const again = mountPicker();
    await again.user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('button', { name: 'Bỏ ghim "Hội chợ Thu 2026"' })).toHaveAttribute('aria-pressed', 'true');
  });
});
