import Image from 'next/image';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/ui';
import { AppIcon } from './app-icon';
import { PLATFORM_APPS } from './apps';
import { AuthBackdrop } from './home-backdrop';

/**
 * The frame of the sign-in screens (đăng nhập, quên mật khẩu, MFA, chờ duyệt), before any session exists: the home
 * screen's artwork over the whole window, the platform's name and its apps on the left, the screen's card on the right.
 * On phones the name sits above the card and the apps are left out. The platform is internal, so there is no sign-up.
 */
export function AuthFrame({ children }: { children: ReactNode }) {
  const apps = PLATFORM_APPS.filter((a) => !a.planned);
  return (
    <div className="relative flex min-h-dvh flex-col">
      <AuthBackdrop />
      <div className="relative flex h-16 items-center justify-between px-4 sm:px-8">
        <span className="flex items-center gap-2.5">
          <span className="flex h-10 items-center rounded-control bg-paper px-2 shadow-tile">
            <Image src="/icons/logo-192.png" alt="" width={166} height={64} priority className="h-6 w-auto" />
          </span>
          <span className="text-sm font-semibold text-on-hero max-sm:sr-only">Hệ thống quản trị SCE</span>
        </span>
        <span className="rounded-full bg-surface shadow-tile">
          <ThemeToggle />
        </span>
      </div>

      <main id="main-content" tabIndex={-1} className="relative flex flex-1 items-start justify-center px-4 pb-[clamp(7rem,11vw,12rem)] pt-4 outline-none sm:pt-10 lg:items-center lg:pt-0">
        <div className="grid w-full max-w-6xl items-center gap-8 lg:grid-cols-[1fr_28rem] lg:gap-16">
          <section aria-labelledby="auth-title" className="text-center text-on-hero lg:text-left">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-on-hero-muted max-lg:hidden">Trung tâm Xúc tiến đầu tư và Hỗ trợ doanh nghiệp Hà Nội</p>
            <h1 id="auth-title" className="text-2xl font-bold tracking-tight sm:text-3xl lg:mt-3 lg:text-[2.75rem] lg:leading-[1.15]">
              Hệ thống quản trị <span className="whitespace-nowrap">nội bộ SCE</span>
            </h1>
            <p className="mt-2 text-sm text-on-hero-muted lg:hidden">Trung tâm Xúc tiến đầu tư và Hỗ trợ doanh nghiệp Hà Nội</p>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-on-hero-muted max-lg:hidden">
              Một tài khoản cho mọi ứng dụng nghiệp vụ, trong không gian làm việc số chung của cán bộ Trung tâm.
            </p>
            <ul aria-label="Các ứng dụng" className="mt-10 flex max-w-xl flex-wrap gap-3 max-lg:hidden">
              {apps.map((a) => (
                <li key={a.id} className="flex items-center gap-2.5 rounded-full border border-hero-line bg-hero-chip py-1.5 pl-1.5 pr-4 backdrop-blur-sm">
                  <span className="flex size-9 items-center justify-center rounded-full bg-paper"><AppIcon app={a} size="sm" /></span>
                  <span className="text-sm text-on-hero">{a.name}</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="mx-auto w-full max-w-md lg:max-w-none">
            <div className="rounded-modal shadow-[0_28px_70px_-24px_rgb(3_10_35/0.75)]">{children}</div>
          </div>
        </div>
      </main>
    </div>
  );
}
