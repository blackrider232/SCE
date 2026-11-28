'use client';

import Link from 'next/link';
import { basePathPrefix } from '@/core/nas/connector';
import type { ButtonProps, IconButtonProps } from './kit.types';
import { Icon, Spinner } from './icons';
import { Button as ShadcnButton, buttonVariants } from './shadcn/button';
import { cn } from './shadcn/utils';

// The kit's buttons are shadcn/ui Buttons. The kit names its variants by intent; shadcn by look.
const VARIANT = { primary: 'default', secondary: 'outline', ghost: 'ghost', danger: 'destructive' } as const;

// The 700 step with white text in both themes: a confirm tone stays solid, never a pastel glow on dark.
const ACCENT_PRIMARY = 'bg-(--t700) text-on-solid hover:bg-(--t800) active:bg-(--t800) disabled:bg-surface-3 disabled:text-control-border';

export function buttonClass(variant: NonNullable<ButtonProps['variant']>, accent?: ButtonProps['accent'], size: NonNullable<ButtonProps['size']> = 'md'): string {
  return cn(buttonVariants({ variant: VARIANT[variant], size: size === 'lg' ? 'lg' : 'default' }), accent && variant === 'primary' && ACCENT_PRIMARY);
}

export function Button({ variant = 'primary', accent, icon, loading, disabled, type = 'button', onClick, href, newTab, pressed, size = 'md', block, children }: ButtonProps) {
  const look = { variant: VARIANT[variant], size: size === 'lg' ? ('lg' as const) : ('default' as const) };
  const cls = cn(accent && variant === 'primary' && ACCENT_PRIMARY, block && 'w-full');
  const body = (
    <>
      {loading ? <Spinner /> : icon ? <Icon name={icon} /> : null}
      {children}
    </>
  );
  if (href && !disabled) {
    const newTabHref = href.startsWith('/') ? `${basePathPrefix().replace(/\/$/, '')}${href}` : href;
    return (
      <ShadcnButton asChild {...look} className={cls}>
        {newTab ? (
          <a href={newTabHref} target="_blank" rel="noopener noreferrer" data-tone={accent}>
            {body}
            {' '}
            <span className="sr-only">(mở tab mới)</span>
          </a>
        ) : (
          <Link href={href} data-tone={accent}>{body}</Link>
        )}
      </ShadcnButton>
    );
  }
  return (
    <ShadcnButton
      {...look}
      type={type}
      onClick={(e) => {
        if (loading) e.preventDefault();
        else onClick?.();
      }}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      aria-pressed={pressed}
      data-tone={accent}
      className={cls}
    >
      {body}
    </ShadcnButton>
  );
}

const ICON_BASE =
  'inline-flex size-touch shrink-0 items-center justify-center rounded-control transition-colors disabled:cursor-not-allowed disabled:opacity-40';

/** Icon-only: `label` is the accessible name and the tooltip. A tone colours the glyph and its hover tint. */
export function IconButton({ icon, label, onClick, href, disabled, tone, pressed }: IconButtonProps) {
  const cls = cn(ICON_BASE, tone ? 'text-(--tone-fg) hover:bg-(--tone-bg) active:bg-(--tone-bg)' : 'text-ink-muted hover:bg-surface-3 hover:text-ink active:bg-surface-3 aria-pressed:bg-selected aria-pressed:text-link');
  if (href && !disabled) {
    return (
      <ShadcnButton asChild variant="ghost" size="icon" className={cls}>
        <Link href={href} aria-label={label} title={label} data-tone={tone}>
          <Icon name={icon} size={16} />
        </Link>
      </ShadcnButton>
    );
  }
  return (
    <ShadcnButton variant="ghost" size="icon" type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} aria-pressed={pressed} data-tone={tone} className={cls}>
      <Icon name={icon} size={16} />
    </ShadcnButton>
  );
}
