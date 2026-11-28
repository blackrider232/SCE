'use client';

// The sign-in screens. Each form validates with the shared zod schema, calls a
// browser auth flow, and on success loads the next page in full so the proxy
// sees the new session cookie and routes it through the gate.

import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { Alert, Button, Form, FormField, Select, TextInput, useZodForm } from '@/components/ui';
import {
  authAvailable,
  AUTH_UNAVAILABLE,
  changePassword,
  navigateAfterAuth,
  requestPasswordReset,
  setNewPassword,
  signInWithPassword,
  signUp,
} from '@/core/auth/flows';
import { LANDING, safeNext, type ResetPasswordView } from '../domain/auth-routes';
import { PASSWORD_MIN, SELF_REGISTER_DEPARTMENTS, changePasswordSchema, loginSchema, newPasswordSchema, registerSchema, resetRequestSchema } from '../domain/schemas';
import { useHydrated } from './use-hydrated';

const go = (path: string) => navigateAfterAuth(path);

const registerFormSchema = registerSchema
  .extend({ confirm: z.string({ error: 'Nhập lại mật khẩu' }) })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Hai mật khẩu chưa khớp' });

const REGISTER_DEPARTMENT_OPTIONS = SELF_REGISTER_DEPARTMENTS.map((d) => ({ value: d, label: d }));

export type LoginNotice = 'reset' | 'link_failed' | 'signed_out' | null;
const NOTICES: { readonly [K in Exclude<LoginNotice, null>]: { tone: 'success' | 'warning' | 'info'; text: string } } = {
  reset: { tone: 'success', text: 'Đã đặt mật khẩu mới. Đăng nhập bằng mật khẩu mới.' },
  link_failed: { tone: 'warning', text: 'Liên kết đã hết hạn hoặc đã được dùng. Yêu cầu gửi lại thư.' },
  signed_out: { tone: 'info', text: 'Đã đăng xuất an toàn.' },
};

function Unavailable() {
  return authAvailable() ? null : <Alert tone="info">{AUTH_UNAVAILABLE}</Alert>;
}

export function LoginForm({ next, notice }: { next: string | null; notice: LoginNotice }) {
  const form = useZodForm(loginSchema, { defaultValues: { email: '', password: '' } });
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const target = safeNext(next) ?? LANDING;

  const submit = async (v: { email: string; password: string }) => {
    setError(null);
    const r = await signInWithPassword(v.email, v.password);
    if (r.ok) go(target);
    else setError(r.message);
  };

  return (
    <div className="space-y-5">
      <Unavailable />
      {notice && <Alert tone={NOTICES[notice].tone}>{NOTICES[notice].text}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <Form form={form} onSubmit={submit} className="space-y-5">
        <FormField label="Email công vụ" name="email" required>
          <TextInput name="email" type="email" autoComplete="username" placeholder="Nhập email công vụ" icon="mail" size="lg" />
        </FormField>
        <FormField label="Mật khẩu" name="password" required action={<Link href="/reset-password" className="font-medium text-link hover:underline">Quên mật khẩu?</Link>}>
          <TextInput name="password" type="password" autoComplete="current-password" placeholder="Nhập mật khẩu" icon="lock" size="lg" revealable />
        </FormField>
        <div className="pt-3">
          <Button type="submit" size="lg" block disabled={!hydrated} loading={form.formState.isSubmitting}>Đăng nhập</Button>
        </div>
      </Form>
      <p className="text-center text-sm text-ink-muted">
        Chưa có tài khoản?{' '}
        <Link href="/register" className="font-medium text-link hover:underline">Đăng ký tài khoản mới</Link>
      </p>
    </div>
  );
}

export function RegisterForm() {
  const form = useZodForm(registerFormSchema, {
    defaultValues: { fullname: '', department: '' as never, email: '', password: '', confirm: '' },
  });
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<'confirm_email' | 'pending_approval' | null>(null);

  const submit = async (v: z.output<typeof registerFormSchema>) => {
    setError(null);
    const r = await signUp({
      fullname: v.fullname,
      department: v.department,
      email: v.email,
      password: v.password,
    });
    if (!r.ok) {
      setError(r.message);
      return;
    }
    if (r.value === 'signed_in') {
      go(LANDING);
      return;
    }
    setDone(r.value);
  };

  if (done === 'pending_approval') {
    return (
      <Alert tone="success" title="Đăng ký thành công" action={<Button variant="secondary" href="/login">Về trang đăng nhập</Button>}>
        Tài khoản của bạn đã được tạo và đang chờ Quản trị viên phê duyệt. Sau khi được duyệt, bạn có thể đăng nhập bằng email và mật khẩu vừa đăng ký.
      </Alert>
    );
  }
  if (done === 'confirm_email') {
    return (
      <Alert tone="success" title="Kiểm tra hộp thư xác nhận" action={<Button variant="secondary" href="/login">Về trang đăng nhập</Button>}>
        Mở liên kết xác nhận trong email vừa đăng ký. Sau khi xác nhận, tài khoản vẫn cần Quản trị viên phê duyệt trước khi vào hệ thống.
      </Alert>
    );
  }

  return (
    <div className="space-y-5">
      <Unavailable />
      {error && <Alert tone="danger">{error}</Alert>}
      <Form form={form} onSubmit={submit} className="space-y-4">
        <FormField label="Họ và tên" name="fullname" required>
          <TextInput name="fullname" autoComplete="name" placeholder="Nguyễn Văn A" icon="user" size="lg" />
        </FormField>
        <FormField label="Phòng chuyên môn" name="department" required>
          <Select name="department" options={REGISTER_DEPARTMENT_OPTIONS} placeholder="Chọn phòng chuyên môn" />
        </FormField>
        <FormField label="Email công vụ" name="email" required>
          <TextInput name="email" type="email" autoComplete="email" placeholder="ten@sce.vn" icon="mail" size="lg" />
        </FormField>
        <FormField label="Mật khẩu" name="password" required hint={`Tối thiểu ${PASSWORD_MIN} ký tự.`}>
          <TextInput name="password" type="password" autoComplete="new-password" placeholder="Nhập mật khẩu" icon="lock" size="lg" revealable />
        </FormField>
        <FormField label="Xác nhận mật khẩu" name="confirm" required>
          <TextInput name="confirm" type="password" autoComplete="new-password" placeholder="Nhập lại mật khẩu" icon="lock" size="lg" revealable />
        </FormField>
        <div className="pt-2">
          <Button type="submit" size="lg" block disabled={!hydrated} loading={form.formState.isSubmitting}>Đăng ký tài khoản</Button>
        </div>
      </Form>
      <p className="text-center text-sm text-ink-muted">
        Đã có tài khoản?{' '}
        <Link href="/login" className="font-medium text-link hover:underline">Đăng nhập</Link>
      </p>
    </div>
  );
}

/** The server picks the view from the session (resetPasswordView); nothing in the URL or the browser can pick 'recovery'. */
export function ResetPasswordForm({ view }: { view: Exclude<ResetPasswordView['kind'], 'redirect'> }) {
  if (view === 'recovery') return <NewPasswordForm />;
  if (view === 'change') return <ChangePasswordForm standalone onChanged={() => go(LANDING)} />;
  return <ResetRequestForm />;
}

function ResetRequestForm() {
  const form = useZodForm(resetRequestSchema, { defaultValues: { email: '' } });
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const submit = async (v: { email: string }) => {
    setError(null);
    const r = await requestPasswordReset(v.email);
    if (r.ok) setSentTo(v.email);
    else setError(r.message);
  };
  if (sentTo) {
    return (
      <Alert tone="success" title="Đã gửi email" action={<Button variant="secondary" href="/login">Về trang đăng nhập</Button>}>
        Nếu {sentTo} đã có tài khoản, hộp thư sẽ nhận một liên kết đặt lại mật khẩu trong vài phút. Liên kết chỉ dùng được một lần.
      </Alert>
    );
  }
  return (
    <div className="space-y-4">
      <Unavailable />
      {error && <Alert tone="danger">{error}</Alert>}
      <Form form={form} onSubmit={submit} className="space-y-5">
        <FormField label="Email công vụ" name="email" required hint="Hệ thống gửi liên kết đặt lại mật khẩu tới email này.">
          <TextInput name="email" type="email" autoComplete="email" placeholder="Nhập email công vụ" icon="mail" size="lg" />
        </FormField>
        <div className="pt-3">
          <Button type="submit" size="lg" block disabled={!hydrated} loading={form.formState.isSubmitting}>Gửi liên kết đặt lại</Button>
        </div>
      </Form>
      <p className="text-center text-sm">
        <Link href="/login" className="font-medium text-link hover:underline">Quay lại đăng nhập</Link>
      </p>
    </div>
  );
}

function NewPasswordForm() {
  const form = useZodForm(newPasswordSchema, { defaultValues: { password: '', confirm: '' } });
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const submit = async (v: { password: string }) => {
    setError(null);
    const r = await setNewPassword(v.password);
    if (r.ok) go(LANDING);
    else setError(r.message);
  };
  return (
    <div className="space-y-5">
      {error && <Alert tone="danger">{error}</Alert>}
      <Form form={form} onSubmit={submit} className="space-y-5">
        <FormField label="Mật khẩu mới" name="password" required hint={`Tối thiểu ${PASSWORD_MIN} ký tự.`}>
          <TextInput name="password" type="password" autoComplete="new-password" icon="lock" size="lg" revealable />
        </FormField>
        <FormField label="Nhập lại mật khẩu mới" name="confirm" required>
          <TextInput name="confirm" type="password" autoComplete="new-password" icon="lock" size="lg" revealable />
        </FormField>
        <div className="pt-3">
          <Button type="submit" size="lg" block disabled={!hydrated} loading={form.formState.isSubmitting}>Đặt mật khẩu mới</Button>
        </div>
      </Form>
    </div>
  );
}

/** A signed-in password change: GoTrue re-checks the current password (core B37, Q3). */
/** `standalone`: the sign-in screens' large fields and full-width button; the profile page keeps the compact form. */
export function ChangePasswordForm({ onChanged, standalone = false }: { onChanged: () => void; standalone?: boolean }) {
  const form = useZodForm(changePasswordSchema, { defaultValues: { current: '', password: '', confirm: '' } });
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const submit = async (v: { current: string; password: string }) => {
    setError(null);
    const r = await changePassword(v.current, v.password);
    if (!r.ok) return setError(r.message);
    form.reset({ current: '', password: '', confirm: '' });
    onChanged();
  };
  if (!authAvailable()) return <Alert tone="info">{AUTH_UNAVAILABLE}</Alert>;
  const big = standalone ? ({ icon: 'lock', size: 'lg', revealable: true } as const) : {};
  return (
    <Form form={form} onSubmit={submit} className={standalone ? 'space-y-5' : 'space-y-3'}>
      {error && <Alert tone="danger">{error}</Alert>}
      <FormField label="Mật khẩu hiện tại" name="current" required>
        <TextInput name="current" type="password" autoComplete="current-password" {...big} />
      </FormField>
      <FormField label="Mật khẩu mới" name="password" required hint={`Tối thiểu ${PASSWORD_MIN} ký tự.`}>
        <TextInput name="password" type="password" autoComplete="new-password" {...big} />
      </FormField>
      <FormField label="Nhập lại mật khẩu mới" name="confirm" required>
        <TextInput name="confirm" type="password" autoComplete="new-password" {...big} />
      </FormField>
      {standalone ? (
        <div className="pt-3">
          <Button type="submit" size="lg" block disabled={!hydrated} loading={form.formState.isSubmitting}>Đổi mật khẩu</Button>
        </div>
      ) : (
        <Button type="submit" variant="secondary" icon="lock" disabled={!hydrated} loading={form.formState.isSubmitting}>Đổi mật khẩu</Button>
      )}
    </Form>
  );
}
