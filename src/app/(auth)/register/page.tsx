import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentGate } from '@/core/auth/server';
import { AuthCard, RegisterForm, screenRedirect } from '@/features/core';

export const metadata: Metadata = { title: 'Đăng ký tài khoản' };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [{ next }, gate] = await Promise.all([searchParams, currentGate()]);
  const to = screenRedirect('login', gate, next ?? null);
  if (to) redirect(to);
  return (
    <AuthCard
      title="Đăng ký tài khoản"
      subtitle="Tài khoản mới cần Quản trị viên phê duyệt trước khi vào Hệ thống quản trị SCE."
    >
      <RegisterForm />
    </AuthCard>
  );
}
