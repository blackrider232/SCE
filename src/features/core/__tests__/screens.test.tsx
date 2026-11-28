import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderUi, withAppContext } from '@/components/ui/__tests__/helpers';
import type { Profile } from '@/core/auth';
import type { EventId, Instant } from '@/core/brand';
import { testActor, XTDT } from '@/core/testing/actors';
import { AuditScreen } from '../components/audit-screen';
import { TotpEnroll } from '../components/totp';
import { UsersScreen } from '../components/users-screen';
import { HolidaysEditor } from '../components/settings-screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
const dispatch = vi.fn();
vi.mock('@/core/commands/dispatch', () => ({ dispatch: (...a: unknown[]) => dispatch(...a) }));

const XSS = '<img src=x onerror="window.__pwned=1">';
const E = 'e0000000-0000-4000-8000-000000000001' as EventId;

describe('the sign-up request on the wire', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock('@supabase/ssr');
    vi.resetModules();
  });

  it('carries fullname and department in metadata, no role, and a callback redirect', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'pk');
    vi.stubEnv('SCE_DEV_MEMORY', '');
    const signUp = vi.fn(async () => ({ data: { session: null }, error: null }));
    vi.doMock('@supabase/ssr', () => ({ createBrowserClient: () => ({ auth: { signUp } }) }));
    vi.resetModules();
    const flows = await import('@/core/auth/flows');
    const r = await flows.signUp({ email: 'a@sce.vn', password: 'matkhau123', fullname: 'A', department: XTDT });
    expect(r).toEqual({ ok: true, value: 'confirm_email' });
    expect(signUp).toHaveBeenCalledWith({
      email: 'a@sce.vn',
      password: 'matkhau123',
      options: { data: { fullname: 'A', department: XTDT }, emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Fpending` },
    });
  });
});

beforeEach(() => dispatch.mockReset());

describe('admin screens render user text as text (core B29)', () => {
  const evil: Profile = { ...testActor('user', XTDT).profile, fullname: `${XSS} Cán bộ`, status: 'pending' };
  const admin = testActor('admin', null).profile;

  it('users list', () => {
    renderUi(withAppContext(<UsersScreen profiles={[admin, evil]} canManage selfId={admin.id} scopedTo={null} />));
    expect(document.querySelector('img[src=x], script')).toBeNull();
    expect(screen.getByText(`${XSS} Cán bộ`)).toBeInTheDocument();
    expect(screen.getByText('Quản trị viên cuối cùng')).toBeInTheDocument();
    expect(screen.getByText('1 tài khoản chờ duyệt')).toBeInTheDocument();
  });

  it('approves one account at a time, after showing its department and role; no approve-all next to the list', async () => {
    dispatch.mockResolvedValue({ ok: true, value: 1 });
    const second: Profile = { ...testActor('user', XTDT, { status: 'pending' }).profile, fullname: 'Người chờ thứ hai' };
    const { user } = renderUi(withAppContext(<UsersScreen profiles={[admin, evil, second]} canManage selfId={admin.id} scopedTo={null} />));
    expect(screen.queryByRole('button', { name: /Duyệt cả/ })).toBeNull();
    const row = screen.getAllByRole('row').find((r) => r.textContent?.includes(`${XSS} Cán bộ`))!;
    await user.click(within(row).getByRole('button', { name: 'Duyệt' }));
    const dialog = await screen.findByRole('dialog', { name: 'Duyệt tài khoản' });
    expect(within(dialog).getByLabelText(/Phòng chuyên môn/)).toHaveValue(XTDT);
    expect(within(dialog).getByLabelText(/Vai trò phân quyền/)).toHaveValue('user');
    expect(dispatch).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Duyệt tài khoản' }));
    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1));
    expect(dispatch).toHaveBeenCalledWith('core.users.setStatus', { ids: [evil.id], status: 'active' });
  });

  it('offers approving every pending account only in the pending view, behind a confirm that lists them', async () => {
    const second: Profile = { ...testActor('user', XTDT, { status: 'pending' }).profile, fullname: 'Người chờ thứ hai' };
    const { user } = renderUi(withAppContext(<UsersScreen profiles={[admin, evil, second]} canManage selfId={admin.id} scopedTo={null} />));
    await user.click(screen.getByRole('button', { name: 'Xem tài khoản chờ duyệt' }));
    expect(screen.getAllByRole('row')).toHaveLength(1 + 2);
    await user.click(screen.getByRole('button', { name: /Duyệt cả 2 tài khoản/ }));
    const confirm = await screen.findByRole('alertdialog');
    expect(confirm).toHaveTextContent(`Người chờ thứ hai (${XTDT}, Chuyên viên)`);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('hides every action from a reader without core.users.manage (core B38)', () => {
    renderUi(withAppContext(<UsersScreen profiles={[admin, evil]} canManage={false} selfId={admin.id} scopedTo={XTDT} />));
    expect(screen.queryByRole('button', { name: /Thao tác với/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Phê duyệt|Duyệt/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thêm tài khoản' })).toBeNull();
  });

  it('audit log', () => {
    renderUi(withAppContext(
      <AuditScreen
        rows={[{ id: 3, at: '2026-11-04T02:00:00.000Z' as Instant, actorEmail: 'a@sce.vn', action: `${XSS}`, summary: `Tên hiển thị: "x" → "${XSS}"`, eventId: E, entity: 'profile', entityId: '1' }]}
        filter={{}} before={null} nextBefore={2} facets={{ actions: [XSS], entities: ['profile'] }} events={[{ id: E, name: `${XSS} Sự kiện` }]}
      />,
    ));
    expect(document.querySelector('img[src=x], script')).toBeNull();
    expect(screen.getByText(`Tên hiển thị: "x" → "${XSS}"`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cũ hơn' })).toHaveAttribute('href', '/admin/audit?before=2');
  });
});

describe('TOTP enrolment', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('says the auth server is missing instead of failing when Supabase is not configured', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    renderUi(withAppContext(<TotpEnroll onEnrolled={vi.fn()} />));
    expect(screen.getByText(/Chưa kết nối máy chủ xác thực/)).toBeInTheDocument();
  });
});

describe('holidays editor', () => {
  it('warns an editor that a change moves the deadlines and countdowns of existing events', () => {
    renderUi(withAppContext(<HolidaysEditor year={2027} years={[2027]} canEdit />));
    expect(screen.getByText(/hạn chót và số ngày đếm ngược của các sự kiện đã có/)).toBeInTheDocument();
  });
});
