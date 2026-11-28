import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentGate } from '@/core/auth/server';
import { AuthCard, LoginForm, screenRedirect, type LoginNotice } from '@/features/core';

export const metadata: Metadata = { title: 'Đăng nhập' };

const NOTICES: ReadonlyArray<Exclude<LoginNotice, null>> = ['reset', 'link_failed', 'signed_out'];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; notice?: string }> }) {
  const [{ next, notice }, gate] = await Promise.all([searchParams, currentGate()]);
  const to = screenRedirect('login', gate, next ?? null);
  if (to) redirect(to);
  return (
    <AuthCard
      title="Đăng nhập"
      subtitle="Dùng email công vụ và mật khẩu được cấp để vào Hệ thống quản trị SCE."
    >
      <LoginForm next={next ?? null} notice={NOTICES.find((n) => n === notice) ?? null} />
    </AuthCard>
  );
}
