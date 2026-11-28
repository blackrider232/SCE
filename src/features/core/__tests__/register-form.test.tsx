import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderUi } from '@/components/ui/__tests__/helpers';
import { gateFor } from '@/core/auth';
import { parseProfileRow } from '@/core/auth/profile';
import { XTDT } from '@/core/testing/actors';

const mocks = vi.hoisted(() => ({
  signUp: vi.fn(),
  navigateAfterAuth: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/core/auth/flows', async () => {
  const actual = await vi.importActual<typeof import('@/core/auth/flows')>('@/core/auth/flows');
  return {
    ...actual,
    authAvailable: () => true,
    signUp: mocks.signUp,
    navigateAfterAuth: mocks.navigateAfterAuth,
  };
});

const { LoginForm, RegisterForm } = await import('@/features/core');

describe('self-registration with admin approval', () => {
  beforeEach(() => {
    mocks.signUp.mockReset();
    mocks.navigateAfterAuth.mockReset();
  });

  it('shows a link from LoginForm to /register', () => {
    renderUi(<LoginForm next={null} notice={null} />);
    const link = screen.getByRole('link', { name: 'Đăng ký tài khoản mới' });
    expect(link).toHaveAttribute('href', '/register');
  });

  it('validates matching passwords and calls signUp to reach pending approval', async () => {
    const user = userEvent.setup();
    mocks.signUp.mockResolvedValue({ ok: true, value: 'pending_approval' });

    renderUi(<RegisterForm />);

    await user.type(screen.getByLabelText(/Họ và tên/), 'Nguyễn Văn A');
    await user.selectOptions(screen.getByLabelText(/Phòng chuyên môn/), XTDT);
    await user.type(screen.getByLabelText(/Email công vụ/), 'canbo@sce.vn');
    await user.type(screen.getByLabelText(/^Mật khẩu/), 'MatKhau123');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu/), 'KhacMatKhau');
    await user.click(screen.getByRole('button', { name: 'Đăng ký tài khoản' }));

    expect(await screen.findByText('Hai mật khẩu chưa khớp')).toBeInTheDocument();
    expect(mocks.signUp).not.toHaveBeenCalled();

    const confirmInput = screen.getByLabelText(/Xác nhận mật khẩu/);
    await user.clear(confirmInput);
    await user.type(confirmInput, 'MatKhau123');
    await user.click(screen.getByRole('button', { name: 'Đăng ký tài khoản' }));

    expect(mocks.signUp).toHaveBeenCalledWith({
      fullname: 'Nguyễn Văn A',
      department: XTDT,
      email: 'canbo@sce.vn',
      password: 'MatKhau123',
    });
    expect(await screen.findByText('Đăng ký thành công')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về trang đăng nhập' })).toHaveAttribute('href', '/login');
  });

  it('creates a pending user profile on auth.users insert and stays gated until admin approves', async () => {
    const pglite = new PGlite();
    await pglite.exec(readFileSync(join(process.cwd(), 'nas-backend', 'sql', '0000_nas_auth_bootstrap.sql'), 'utf8'));

    const migDir = join(process.cwd(), 'supabase', 'migrations');
    const files = readdirSync(migDir).filter((f) => /^\d{4,14}_.*\.sql$/.test(f)).sort();
    for (const f of files) {
      await pglite.exec(readFileSync(join(migDir, f), 'utf8'));
    }

    // Seed active admin first
    await pglite.exec(`
      insert into auth.users (id, email, password_hash, raw_user_meta_data)
      values ('00000000-0000-4000-8000-000000000001', 'admin@sce.vn', '$2a$10$hash', '{"fullname":"Admin SCE"}');
    `);

    // Self-register a second account
    await pglite.query(
      `insert into auth.users (id, email, password_hash, raw_user_meta_data)
       values ($1::uuid, $2, $3, $4::jsonb)`,
      [
        '00000000-0000-4000-8000-000000000002',
        'moi@sce.vn',
        '$2a$10$newhash',
        JSON.stringify({ fullname: 'Cán bộ mới', department: XTDT }),
      ],
    );

    const beforeRes = await pglite.query<{ _row: unknown }>(
      `select to_jsonb(p) as _row from public.sce_tcsk_profiles p where p.email = 'moi@sce.vn'`,
    );
    const pendingProfile = parseProfileRow(beforeRes.rows[0]!._row);
    expect(pendingProfile).toMatchObject({
      email: 'moi@sce.vn',
      fullname: 'Cán bộ mới',
      role: 'user',
      department: XTDT,
      status: 'pending',
    });
    expect(gateFor({ hasSession: true, profile: pendingProfile, aal: 'aal1', hasVerifiedTotp: false })).toEqual({
      kind: 'pending',
    });

    // Admin approves
    await pglite.exec(`update public.sce_tcsk_profiles set status = 'active' where email = 'moi@sce.vn'`);
    const afterRes = await pglite.query<{ _row: unknown }>(
      `select to_jsonb(p) as _row from public.sce_tcsk_profiles p where p.email = 'moi@sce.vn'`,
    );
    const activeProfile = parseProfileRow(afterRes.rows[0]!._row);
    expect(gateFor({ hasSession: true, profile: activeProfile, aal: 'aal1', hasVerifiedTotp: false })).toEqual({
      kind: 'ok',
    });
  });
});
