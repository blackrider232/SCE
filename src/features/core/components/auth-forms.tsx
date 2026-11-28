'use client';

// The sign-in screens. Each form validates with the shared zod schema, calls a
// browser auth flow, and on success loads the next page in full so the proxy
// sees the new session cookie and routes it through the gate.

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Alert, Button, Form, FormField, TextInput, useZodForm } from '@/components/ui';
import {
  authAvailable,
  AUTH_UNAVAILABLE,
  changePassword,
  enterDemoRuntime,
  isNasAuthRuntime,
  navigateAfterAuth,
  requestPasswordReset,
  setNewPassword,
  signInWithPassword,
} from '@/core/auth/flows';
import { cachedNasUrl, discoverNasUrl, getCustomNasUrl, setCustomNasUrl } from '@/core/nas/connector';
import { LANDING, safeNext, type ResetPasswordView } from '../domain/auth-routes';
import { PASSWORD_MIN, changePasswordSchema, loginSchema, newPasswordSchema, resetRequestSchema } from '../domain/schemas';
import { useHydrated } from './use-hydrated';

const go = (path: string) => navigateAfterAuth(path);

export type LoginNotice = 'reset' | 'link_failed' | 'signed_out' | null;
const NOTICES: { readonly [K in Exclude<LoginNotice, null>]: { tone: 'success' | 'warning' | 'info'; text: string } } = {
  reset: { tone: 'success', text: 'Đã đặt mật khẩu mới. Đăng nhập bằng mật khẩu mới.' },
  link_failed: { tone: 'warning', text: 'Liên kết đã hết hạn hoặc đã được dùng. Yêu cầu gửi lại thư.' },
  signed_out: { tone: 'info', text: 'Đã đăng xuất an toàn.' },
};

function Unavailable() {
  return authAvailable() ? null : <Alert tone="info">{AUTH_UNAVAILABLE}</Alert>;
}

function NasConnectionPanel({ target }: { target: string }) {
  const [status, setStatus] = useState<'checking' | 'connected' | 'offline'>('checking');
  const [nasUrl, setNasUrl] = useState<string | null>(() => cachedNasUrl());
  const [showConfig, setShowConfig] = useState(false);
  const [customInput, setCustomInput] = useState<string>(() => getCustomNasUrl() ?? '');
  const [configError, setConfigError] = useState<string | null>(null);

  const probe = async (force = false) => {
    setStatus('checking');
    const url = await discoverNasUrl(force);
    setNasUrl(url);
    if (!url) {
      setStatus('offline');
      return;
    }
    try {
      const res = await fetch(`${url}/api/health`, { cache: 'no-store' });
      setStatus(res.ok ? 'connected' : 'offline');
    } catch {
      setStatus('offline');
    }
  };

  useEffect(() => {
    let active = true;
    const run = async () => {
      const url = await discoverNasUrl(false);
      if (!active) return;
      setNasUrl(url);
      if (!url) {
        setStatus('offline');
        return;
      }
      try {
        const res = await fetch(`${url}/api/health`, { cache: 'no-store' });
        if (active) setStatus(res.ok ? 'connected' : 'offline');
      } catch {
        if (active) setStatus('offline');
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, []);

  const saveCustomUrl = () => {
    setConfigError(null);
    const trimmed = customInput.trim();
    if (!trimmed) {
      setCustomNasUrl(null);
      void probe(true);
      return;
    }
    setCustomNasUrl(trimmed);
    const saved = getCustomNasUrl();
    if (!saved) {
      setConfigError('URL không hợp lệ. Ví dụ: http://192.168.128.73:3010 hoặc https://ten.trycloudflare.com');
      return;
    }
    void probe(true);
  };

  return (
    <div className="space-y-2 rounded-control border border-line bg-surface-2 px-3 py-2.5 text-xs text-ink-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate font-medium text-ink">
          {status === 'checking' && 'Đang tìm máy chủ Synology NAS…'}
          {status === 'connected' && `Đã kết nối NAS: ${nasUrl}`}
          {status === 'offline' && (nasUrl ? `Không liên lạc được NAS (${nasUrl})` : 'Chưa kết nối được máy chủ Synology NAS')}
        </span>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" onClick={() => void probe(true)}>Kiểm tra lại</Button>
          <Button type="button" variant="secondary" onClick={() => setShowConfig((v) => !v)}>
            {showConfig ? 'Ẩn cấu hình' : 'Cấu hình / Demo'}
          </Button>
        </div>
      </div>

      {showConfig && (
        <div className="space-y-2 border-t border-line pt-2.5">
          <p className="text-ink-2">Nhập địa chỉ NAS nội bộ (LAN) hoặc URL Cloudflare Tunnel nếu truy cập từ xa, hoặc dùng thử ngay bằng Chế độ Demo:</p>
          {configError && <Alert tone="danger">{configError}</Alert>}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="url"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="http://192.168.128.73:3010"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-label="Địa chỉ máy chủ NAS tùy chỉnh"
              className="h-9 flex-1 rounded-control border border-control-border bg-surface px-3 text-sm text-ink outline-none focus:border-brand-500"
            />
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={saveCustomUrl}>Lưu URL</Button>
              <Button type="button" variant="ghost" onClick={() => { setCustomInput(''); setCustomNasUrl(null); void probe(true); }}>Tự động</Button>
            </div>
          </div>
          <div className="flex justify-end pt-1">
            <Button type="button" variant="secondary" icon="star" onClick={() => enterDemoRuntime('admin', target)}>
              Dùng thử Chế độ Demo (không cần NAS)
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function LoginForm({ next, notice }: { next: string | null; notice: LoginNotice }) {
  const form = useZodForm(loginSchema, { defaultValues: { email: '', password: '' } });
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const target = safeNext(next) ?? LANDING;
  const nasMode = hydrated && isNasAuthRuntime();

  const submit = async (v: { email: string; password: string }) => {
    setError(null);
    const r = await signInWithPassword(v.email, v.password);
    if (r.ok) go(target);
    else setError(r.message);
  };

  return (
    <div className="space-y-5">
      <Unavailable />
      {nasMode && <NasConnectionPanel target={target} />}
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
