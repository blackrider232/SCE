'use client';

import Link from 'next/link';
import { useId, useState, type RefObject } from 'react';
import { Icon, Spinner } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import { useTheme } from '@/components/ui/theme';
import { clearUndo } from '@/core/commands';
import { isNasAuthRuntime, navigateAfterAuth, signOutSession } from '@/core/auth/flows';
import type { ShellModel } from './nav-model';
import { AuthBackdrop } from './home-backdrop';
import { SIGN_OUT_PATH } from './session';
import { useDisclosure } from './use-disclosure';

export const SIGN_OUT_FORM_ID = 'sce-sign-out';

export function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(-2).map((w) => w[0]).join('').toUpperCase() || '?';
}

/**
 * The sign-out form. Always mounted, outside any popover, so the idle timer can submit it; the account menu's
 * button points at it with the form attribute. While the server ends the session and the sign-in page loads, the
 * window shows the sign-in screen's artwork with "Đang đăng xuất…", so the page never looks frozen and the hand-over
 * to the sign-in screen is seamless.
 */
export function SignOutForm({ formRef }: { formRef: RefObject<HTMLFormElement | null> }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      <form
        ref={formRef}
        id={SIGN_OUT_FORM_ID}
        method="post"
        action={SIGN_OUT_PATH}
        onSubmit={(e) => {
          if (leaving) return e.preventDefault();
          clearUndo();
          if (isNasAuthRuntime()) {
            e.preventDefault();
            setLeaving(true);
            void signOutSession().finally(() => navigateAfterAuth('/login?notice=signed_out'));
            return;
          }
          setLeaving(true);
        }}
        hidden
      />
      {leaving && <SigningOut />}
    </>
  );
}

function SigningOut() {
  return (
    <div role="status" aria-live="assertive" className="fixed inset-0 z-100 flex items-center justify-center motion-safe:animate-dialog-in">
      <AuthBackdrop />
      <div className="relative flex flex-col items-center gap-4 text-on-hero">
        <span className="flex size-14 items-center justify-center rounded-full bg-hero-chip ring-1 ring-hero-line">
          <Spinner size={26} />
        </span>
        <p className="text-base font-medium">Đang đăng xuất…</p>
      </div>
    </div>
  );
}

const ITEM = 'flex min-h-touch w-full items-center gap-2.5 rounded-control px-2.5 text-left text-sm text-ink hover:bg-surface-3';

/** Avatar button in the masthead: who is signed in, the profile, the theme and sign-out. */
export function AccountMenu({ user, profileHref, pathname }: { user: ShellModel['user']; profileHref: string | null; pathname: string }) {
  const { open, setOpen, root } = useDisclosure(pathname);
  const { theme, toggle } = useTheme();
  const panelId = useId();
  const initials = initialsOf(user.name);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Tài khoản: ${user.name}`}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex min-h-touch items-center gap-2 rounded-control pl-1 pr-1.5 text-masthead-ink transition-colors hover:bg-masthead-hover lg:pr-2',
          open && 'bg-masthead-hover',
        )}
      >
        <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-masthead-accent text-xs font-semibold text-on-primary">{initials}</span>
        <span className="hidden max-w-40 truncate text-sm font-medium lg:block">{user.name}</span>
        <Icon name="chevron-down" size={14} className={cn('hidden text-masthead-muted transition-transform lg:block', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={panelId} className="absolute right-0 top-full z-50 mt-1.5 w-72 max-w-[calc(100vw-1rem)] animate-pop-in rounded-popover border border-line bg-surface p-1.5 text-ink shadow-pop">
          <div className="flex items-center gap-3 px-2.5 pb-2.5 pt-2">
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-on-primary">{initials}</span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
              <p className="truncate text-xs text-ink-muted">{user.roleLabel}{user.department ? ` · ${user.department}` : ''}</p>
            </div>
          </div>
          <div className="space-y-0.5 border-t border-line pt-1.5">
            {profileHref && (
              <Link href={profileHref} onClick={() => setOpen(false)} className={ITEM}>
                <Icon name="user" size={16} className="text-ink-muted" />
                Hồ sơ của tôi
              </Link>
            )}
            <button type="button" onClick={toggle} className={ITEM}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} className="text-ink-muted" />
              {theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            </button>
          </div>
          <div className="mt-1.5 border-t border-line pt-1.5">
            <button type="submit" form={SIGN_OUT_FORM_ID} className={ITEM}>
              <Icon name="log-out" size={16} className="text-ink-muted" />
              Đăng xuất
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
