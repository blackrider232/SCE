import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderUi } from '@/components/ui/__tests__/helpers';
import { RouteSkeleton } from '../route-skeleton';

const nav = vi.hoisted(() => ({ path: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

describe('RouteSkeleton', () => {
  it('on the home screen shows the two widgets with their real titles, busy and announced', () => {
    nav.path = '/';
    renderUi(<RouteSkeleton />);
    const busy = screen.getByRole('status');
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toHaveTextContent('Đang tải…');
    expect(within(busy).getByRole('heading', { name: 'Sự kiện sắp tới' })).toBeInTheDocument();
    expect(within(busy).getByRole('heading', { name: 'Việc cần xử lý' })).toBeInTheDocument();
  });

  it('elsewhere shows the generic page skeleton', () => {
    nav.path = '/admin/users';
    renderUi(<RouteSkeleton />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('heading', { name: 'Sự kiện sắp tới' })).not.toBeInTheDocument();
  });
});
