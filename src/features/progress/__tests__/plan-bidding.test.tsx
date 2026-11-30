import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventId, GroupId, HHmm, Instant, IsoDate, UserId, Version, Vnd } from '@/core/brand';
import { renderUi, testAppContext, withAppContext } from '@/components/ui/__tests__/helpers';
import { registry } from '@/core/registry';
import { BiddingBoard, type MissionId, type PackageId, type ProcessId, type StepId as BidStepId } from '@/features/bidding';
import type { EventPlan, SceEvent } from '../contract';
import type { PlanScreenData } from '../components/plan-context';
import { PlanView } from '../components/plan-view';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
}));
const dispatch = vi.fn();
vi.mock('@/core/commands/dispatch', () => ({ dispatch: (...a: unknown[]) => dispatch(...a) }));

const EVENT_ID = 'e1000000-0000-4000-8000-000000000001' as EventId;
const GROUP_ID = 'g7000000-0000-4000-8000-000000000001' as GroupId;
const USER_ID = 'u1000000-0000-4000-8000-000000000001' as UserId;
const MISSION_ID = 'm1000000-0000-4000-8000-000000000001' as MissionId;
const PKG_ID = 'p1000000-0000-4000-8000-000000000001' as PackageId;
const PKG2_ID = 'p2000000-0000-4000-8000-000000000002' as PackageId;
const PROC_ID = 'r1000000-0000-4000-8000-000000000001' as ProcessId;
const BID_STEP_1 = 'b1000000-0000-4000-8000-000000000001' as BidStepId;
const BID_STEP_2 = 'b2000000-0000-4000-8000-000000000002' as BidStepId;

const EVENT: SceEvent = {
  id: EVENT_ID,
  name: 'Hội nghị Xúc tiến Đầu tư 2026',
  type: 'hoi_nghi',
  eventDate: '2026-12-20' as IsoDate,
  eventTime: '08:30' as HHmm,
  location: 'Trung tâm Hội nghị Quốc gia',
  department: 'Phòng Xúc tiến đầu tư',
  supportingDepartments: [],
  leadPerson: 'Nguyễn Văn A',
  budget: null,
  targetGuests: 200,
  status: 'preparing',
  note: '',
  deletedAt: null,
  version: 1 as Version,
  createdAt: '2026-11-01T00:00:00.000Z' as Instant,
  createdBy: USER_ID,
  updatedAt: '2026-11-01T00:00:00.000Z' as Instant,
  members: [USER_ID],
};

function makePlanData(): PlanScreenData {
  const plan: EventPlan = {
    event: EVENT,
    groups: [
      {
        id: GROUP_ID,
        eventId: EVENT_ID,
        phase: 'phase_prepare',
        name: 'Nhóm 1: Công tác đấu thầu & lựa chọn nhà thầu',
        leadPerson: 'Trần Thị Bình',
        note: 'Đồng bộ với phân hệ Đấu thầu',
        sort: 0,
        version: 1 as Version,
        steps: [],
      },
    ],
  };

  return {
    plans: [plan],
    perms: {
      [EVENT_ID]: {
        write: true,
        edit: true,
        remove: false,
        assign: true,
        completable: [],
      },
    },
    today: '2026-11-15' as IsoDate,
    officers: [{ id: USER_ID, name: 'Trần Thị Bình', department: 'Phòng Xúc tiến đầu tư' }],
    createDepartments: ['Phòng Xúc tiến đầu tư'],
    templates: [],
    linkedBidPackages: [
      {
        id: PKG_ID,
        version: 3 as Version,
        missionId: MISSION_ID,
        missionTitle: 'Tổ chức Hội nghị 2026',
        name: 'Gói thuê âm thanh ánh sáng & LED',
        processTitle: 'Chỉ định thầu rút gọn',
        biddingMethod: 'Chỉ định thầu rút gọn',
        contractType: 'Trọn gói',
        department: 'Phòng Xúc tiến đầu tư',
        ownerName: 'Trần Thị Bình',
        budget: 450_000_000 as Vnd,
        winningBid: null,
        contractor: '',
        completed: false,
        doneSteps: 1,
        totalSteps: 2,
        currentStepName: 'Thẩm định E-HSDT',
        nextDeadline: '2026-11-28' as IsoDate,
        overdueSteps: 0,
        steps: [
          {
            id: BID_STEP_1,
            name: 'Lập KHLCNT',
            deadline: '2026-11-12' as IsoDate,
            completed: true,
            completedAt: '2026-11-11T04:00:00.000Z' as Instant,
            completedByName: 'Trần Thị Bình',
            overdue: false,
            dueSoon: false,
          },
          {
            id: BID_STEP_2,
            name: 'Thẩm định E-HSDT',
            deadline: '2026-11-28' as IsoDate,
            completed: false,
            completedAt: null,
            completedByName: '',
            overdue: false,
            dueSoon: false,
          },
        ],
      },
    ],
    linkableBidMissions: [
      {
        id: MISSION_ID,
        name: 'Tổ chức Hội nghị 2026',
        department: 'Phòng Xúc tiến đầu tư',
        ownerName: 'Trần Thị Bình',
        packages: [
          {
            id: PKG2_ID,
            version: 4 as Version,
            name: 'Gói in ấn tài liệu sự kiện',
            eventId: null,
            budget: 120_000_000 as Vnd,
            winningBid: null,
            ownerName: 'Trần Thị Bình',
            canLink: true,
          },
        ],
      },
    ],
  };
}

describe('Plan <-> Bidding two-way integration', () => {
  beforeEach(() => {
    dispatch.mockReset();
    dispatch.mockResolvedValue({ ok: true, value: {}, inverse: null });
  });

  it('removes Gói thầu & ngân sách from Tài liệu sự kiện subTabs', () => {
    expect(registry.subTabsOf('reports').map((t) => t.id)).toEqual(['daily', 'official', 'media', 'dashboard']);
  });

  it('renders Nhóm 1 as read-only synced bidding steps without add/edit controls and links existing packages', async () => {
    const { user } = renderUi(withAppContext(<PlanView data={makePlanData()} />, testAppContext()));

    // Nhóm 1 is open and renders synced package + read-only steps from Bidding
    expect(screen.getByText('Gói thuê âm thanh ánh sáng & LED')).toBeInTheDocument();
    expect(screen.getByText('Lập KHLCNT')).toBeInTheDocument();
    expect(screen.getByText('Thẩm định E-HSDT')).toBeInTheDocument();

    // Strict read-only: no add step button, no group menu, no editable checkboxes for bidding steps
    expect(screen.queryByRole('button', { name: /Thêm bước việc vào "Nhóm 1: Công tác đấu thầu & lựa chọn nhà thầu"/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Thao tác với nhóm "Nhóm 1: Công tác đấu thầu & lựa chọn nhà thầu"/ })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Lập KHLCNT' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Thẩm định E-HSDT' })).toBeNull();
    expect(screen.getByText(/mọi thao tác khởi tạo, chỉnh sửa và cập nhật bước việc thực hiện bên phân hệ Đấu thầu/)).toBeInTheDocument();

    // No duplicate bottom PlanBiddingSection when Nhóm 1 already hosts bidding progress
    expect(screen.queryByText('Tiến độ gói thầu liên kết (Phân hệ Đấu thầu)')).toBeNull();

    expect(screen.getByRole('link', { name: 'Phân hệ Đấu thầu' })).toHaveAttribute('href', `/bidding?event=${EVENT_ID}`);
    expect(screen.getByRole('link', { name: /Xem ở Đấu thầu/ })).toHaveAttribute('href', `/bidding?pkg=${PKG_ID}`);

    await user.click(screen.getByRole('button', { name: 'Liên kết gói thầu' }));
    const dialog = await screen.findByRole('dialog', { name: /Liên kết nhiệm vụ thuộc phân hệ Đấu thầu/ });
    expect(within(dialog).getByRole('checkbox', { name: /Gói in ấn tài liệu sự kiện/ })).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Lưu liên kết' }));

    expect(dispatch).toHaveBeenCalledWith('bidding.packages.update', {
      id: PKG2_ID,
      version: 4,
      patch: { eventId: EVENT_ID },
    });
  });

  it('pre-selects the linked event in BiddingBoard PackageCreateDialog and links back to Plan', async () => {
    const { user } = renderUi(
      withAppContext(
        <BiddingBoard
          data={{
            missions: [
              {
                id: MISSION_ID,
                name: 'Nhiệm vụ Đấu thầu 2026',
                deadline: '2026-12-10' as IsoDate,
                ownerUserId: USER_ID,
                ownerName: 'Trần Thị Bình',
                department: 'Phòng Xúc tiến đầu tư',
                completed: false,
                updatedAt: '2026-11-01T00:00:00.000Z' as Instant,
                version: 1 as Version,
              },
            ],
            packages: [],
            steps: [],
            processes: [
              {
                id: PROC_ID,
                key: 'cd_rut_gon',
                title: 'Chỉ định thầu rút gọn',
                steps: [{ name: 'Lập KHLCNT', days: 5, dayType: 'workday', templateForm: null }],
                sort: 1,
                updatedAt: '2026-11-01T00:00:00.000Z' as Instant,
                version: 1 as Version,
              },
            ],
            events: [
              {
                id: EVENT_ID,
                name: 'Hội nghị Xúc tiến Đầu tư 2026',
                eventDate: '2026-12-20' as IsoDate,
                department: 'Phòng Xúc tiến đầu tư',
              },
            ],
          }}
          today={'2026-11-15' as IsoDate}
          me={{ id: USER_ID, name: 'Trần Thị Bình' }}
          perms={{
            manageAll: true,
            work: true,
            canManageTemplates: false,
            readActivity: true,
            departmentScope: null,
            ownerScope: null,
          }}
          officers={[{ id: USER_ID, name: 'Trần Thị Bình', department: 'Phòng Xúc tiến đầu tư' }]}
          initialEventId={EVENT_ID}
        />,
        testAppContext(),
      ),
    );

    expect(screen.getByText(`Đang liên kết với sự kiện: ${EVENT.name}`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Quay lại Kế hoạch sự kiện' })).toHaveAttribute('href', `/events/${EVENT_ID}/plan`);

    await user.click(screen.getByRole('button', { name: 'Thêm gói thầu' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm gói thầu, nhiệm vụ cụ thể' });
    const eventSelect = within(dialog).getByRole('combobox', { name: /Gắn với sự kiện tổ chức/ }) as HTMLSelectElement;
    expect(eventSelect.value).toBe(EVENT_ID);
  });
});
