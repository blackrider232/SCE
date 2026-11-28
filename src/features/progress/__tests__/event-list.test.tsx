import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EventId, GroupId, Instant, IsoDate, StepId, Version } from '@/core/brand';
import { renderUi, withAppContext } from '@/components/ui/__tests__/helpers';
import type { EventPlan } from '../contract';
import { EventsDashboard } from '../components/events-dashboard';
import { PAGE_SIZE } from '../components/event-list';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/core/commands/dispatch', () => ({ dispatch: vi.fn() }));

const at = '2026-11-01T00:00:00.000Z' as Instant;
const uuid = (n: number, kind: string) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function plan(n: number, over: { name?: string; date?: string; stepName?: string; done?: boolean } = {}): EventPlan {
  const E = uuid(n, 'e') as EventId;
  const G = uuid(n, 'b') as GroupId;
  return {
    event: {
      id: E, name: over.name ?? `Sự kiện số ${n}`, type: 'hoi_nghi', eventDate: (over.date ?? '2099-12-15') as IsoDate, eventTime: '08:30' as EventPlan['event']['eventTime'],
      location: 'Hà Nội', department: 'Phòng Xúc tiến đầu tư', supportingDepartments: [], leadPerson: '', budget: null, targetGuests: 100,
      status: 'preparing', note: '', deletedAt: null, version: 1 as Version, createdAt: at, createdBy: null, updatedAt: at, members: [],
    },
    groups: [{
      id: G, eventId: E, phase: 'phase_prepare', name: 'Nhóm chuẩn bị', leadPerson: '', note: '', sort: 0, version: 1 as Version,
      steps: [{
        id: uuid(n, 'a') as StepId, eventId: E, groupId: G, name: over.stepName ?? 'Gửi giấy mời', requirement: '', offsetDays: 3, dayType: 'workday', targetPhase: 'before',
        completedAt: over.done ? at : null, completedBy: null, assigneeUserId: null, assignee: '', templateKey: '', subTasks: [], links: [], sort: 0, version: 1 as Version,
      }],
    }],
  };
}

const data = (plans: EventPlan[]) => ({
  plans,
  perms: Object.fromEntries(plans.map((p) => [p.event.id, { write: true, edit: true, remove: true, assign: true, completable: p.groups.flatMap((g) => g.steps.map((s) => s.id)) }])),
  officers: [],
  today: '2026-11-08' as IsoDate,
  createDepartments: [],
  templates: [],
});
const mount = (plans: EventPlan[]) => renderUi(withAppContext(<EventsDashboard data={data(plans)} initialPopup={null} />));

describe('event list', () => {
  it('links a row to the event\'s own page and has no expand control', () => {
    mount([plan(1, { name: 'Hội nghị Tokyo' })]);
    const row = screen.getByRole('article', { name: 'Hội nghị Tokyo' });
    expect(within(row).getByRole('link', { name: 'Hội nghị Tokyo' })).toHaveAttribute('href', '/events/e0000000-0000-4000-8000-000000000001/overview');
    expect(screen.queryByRole('button', { name: /Xem kế hoạch của/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Mở rộng tất cả')).not.toBeInTheDocument();
    expect(screen.queryByText('Nhóm chuẩn bị')).not.toBeInTheDocument();
  });

  it('pages a long list and says which rows are shown', async () => {
    const { user } = mount(Array.from({ length: PAGE_SIZE + 5 }, (_, i) => plan(i + 1)));
    expect(screen.getAllByRole('article')).toHaveLength(PAGE_SIZE);
    expect(screen.getByText(`Hiển thị 1 đến ${PAGE_SIZE} trên ${PAGE_SIZE + 5} sự kiện`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trước' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Sau' }));
    expect(screen.getAllByRole('article')).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Sau' })).toBeDisabled();
  });

  it('has no paging bar when everything fits on one page', () => {
    mount([plan(1), plan(2)]);
    expect(screen.queryByRole('navigation', { name: 'Phân trang' })).not.toBeInTheDocument();
  });

  it('counts events per status tab and filters by the tab picked, back on the first page', async () => {
    const plans = [...Array.from({ length: PAGE_SIZE + 2 }, (_, i) => plan(i + 1)), plan(90, { name: 'Đã xong', done: true })];
    const { user } = mount(plans);
    const tabs = screen.getByRole('tablist');
    expect(within(tabs).getByRole('tab', { name: /Tất cả/ })).toHaveTextContent(String(plans.length));
    await user.click(screen.getByRole('button', { name: 'Sau' }));
    await user.click(within(tabs).getByRole('tab', { name: /Đã hoàn thành/ }));
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Đã xong']);
  });

  it('says where a search matched inside the plan, since the plan is not shown', async () => {
    const { user } = mount([plan(1, { name: 'Hội nghị A', stepName: 'Thuê phiên dịch cabin' }), plan(2, { name: 'Hội nghị B' })]);
    await user.type(screen.getByRole('searchbox'), 'phien dich');
    const rows = screen.getAllByRole('article');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Khớp trong kế hoạch: Bước "Thuê phiên dịch cabin"');
  });
});
