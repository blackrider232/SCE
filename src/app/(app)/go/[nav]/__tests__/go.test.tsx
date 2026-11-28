import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

type Row = { id: string; name: string; eventDate: string; department: string; location: string };
const events = vi.hoisted(() => ({ list: [] as Row[] }));
vi.mock('@/core/auth/server', () => ({ requestContext: async () => ({}) }));
vi.mock('@/features/progress/server', () => ({ listEvents: async () => events.list }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), notFound: () => { throw Object.assign(new Error('NEXT_NOT_FOUND'), { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }); } }));

import GoPage from '../page';

const row = (id: string, name: string, eventDate: string): Row => ({ id, name, eventDate, department: 'Phòng Xúc tiến đầu tư', location: 'Hà Nội' });
const go = (nav: string) => GoPage({ params: Promise.resolve({ nav }) });
const notFound = async (nav: string) => {
  try {
    await go(nav);
  } catch (e) {
    return (e as { digest?: string }).digest === 'NEXT_HTTP_ERROR_FALLBACK;404';
  }
  return false;
};

describe('/go/[nav]', () => {
  beforeEach(() => {
    events.list = [];
  });
  afterEach(cleanup);

  it('asks which event to open the area in, instead of silently picking the nearest one', async () => {
    events.list = [row('past', 'Hội nghị cũ', '2026-10-01'), row('later', 'Hội chợ cuối năm', '2099-12-20'), row('soon', 'Diễn đàn sắp tới', '2099-11-26')];
    render(await go('guests'));
    expect(screen.getByRole('heading', { name: /Chọn sự kiện để mở/ })).toBeTruthy();
    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.getAttribute('href'))).toEqual(expect.arrayContaining(['/events/soon/guests', '/events/later/guests', '/events/past/guests']));
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(3);
  });

  it('opens the segment of the entry asked for', async () => {
    events.list = [row('e1', 'Hội nghị', '2099-11-26')];
    render(await go('booths'));
    expect(screen.getByRole('option').getAttribute('href')).toBe('/events/e1/booths');
  });

  it('shows an empty state, not a 404, when there is no event', async () => {
    render(await go('guests'));
    expect(screen.getByText('Chưa có sự kiện nào')).toBeTruthy();
  });

  it('refuses a segment the manifests do not declare', async () => {
    events.list = [row('e1', 'Hội nghị', '2099-11-26')];
    expect(await notFound('..%2Fadmin')).toBe(true);
    expect(await notFound('nope')).toBe(true);
  });
});
