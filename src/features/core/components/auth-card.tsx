import type { ReactNode } from 'react';

/**
 * The card of every sign-in screen (đăng nhập, đặt lại mật khẩu, xác thực hai lớp, chờ duyệt), in the ChatGPT manner:
 * a large centred title and one line under it, generous padding, then the screen's form. The (auth) frame gives it
 * its shadow.
 */
export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section aria-labelledby="auth-card-title" className="overflow-hidden rounded-modal border border-line bg-surface">
      <div className="p-6 sm:p-10">
        <h2 id="auth-card-title" className="text-balance text-center text-3xl font-semibold tracking-tight text-ink">{title}</h2>
        <p className="mx-auto mt-2 max-w-sm text-balance text-center text-sm leading-6 text-ink-muted">{subtitle}</p>
        <div className="mt-8">{children}</div>
      </div>
      {footer && <div className="border-t border-line px-6 py-4 text-xs text-ink-muted sm:px-10">{footer}</div>}
    </section>
  );
}
