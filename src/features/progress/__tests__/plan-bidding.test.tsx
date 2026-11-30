import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventId, GroupId, HHmm, Instant, IsoDate, StepId, UserId, Version, Vnd } from '@/core/brand';
import { renderUi, testAppContext, withAppContext } from '@/components/ui/__tests__/helpers';
import { registry } from '@/core/registry';
import { BiddingBoard, type MissionId, type PackageId, type ProcessId } from '@/features/bidding';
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
const STEP_ID = 's7000000-0000-4000-8000-000000000001' as StepId;
const USER_ID = 'u1000000-0000-4000-8000-000000000001' as UserId;
const MISSION_ID = 'm1000000-0000-4000-8000-000000000001' as MissionId;
const PKG_ID = 'p1000000-0000-4000-8000-000000000001' as PackageId;
const PKG2_ID = 'p2000000-0000-4000-8000-000000000002' as PackageId;
const PROC_ID = 'r1000000-0000-4000-8000-000000000001' as ProcessId;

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
        steps: [
          {
            id: STEP_ID,
            eventId: EVENT_ID,
            groupId: GROUP_ID,
            name: 'Lập dự toán, KHLCNT & khởi tạo gói thầu',
            requirement: '',
            targetPhase: 'before',
            offsetDays: 30,
            dayType: 'calendar',
            assigneeUserId: USER_ID,
            assignee: 'Trần Thị Bình',
            templateKey: '',
            subTasks: [],
            links: [],
            sort: 0,
            completedAt: null,
            completedBy: null,
            version: 1 as Version,
          },
        ],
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
        completable: [STEP_ID],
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
        doneSteps: 2,
        totalSteps: 5,
        currentStepName: 'Thẩm định E-HSDT',
        nextDeadline: '2026-11-28' as IsoDate,
        overdueSteps: 0,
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

  it('shows Nhóm 1 bidding link, live linked package progress on PlanView, and links existing packages', async () => {
    const { user } = renderUi(withAppContext(<PlanView data={makePlanData()} />, testAppContext()));

    const groupLink = screen.getByRole('link', { name: 'Phân hệ Đấu thầu' });
    expect(groupLink).toHaveAttribute('href', `/bidding?event=${EVENT_ID}`);

    expect(screen.getByText('Tiến độ gói thầu liên kết (Phân hệ Đấu thầu)')).toBeInTheDocument();
    expect(screen.getByText('Gói thuê âm thanh ánh sáng & LED')).toBeInTheDocument();
    expect(screen.getByText('Tiến độ: 2/5 bước')).toBeInTheDocument();
    expect(screen.getByText('Thẩm định E-HSDT')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Mở phân hệ Đấu thầu/ })).toHaveAttribute('href', `/bidding?event=${EVENT_ID}`);
    expect(screen.getByRole('link', { name: /Xem ở Đấu thầu/ })).toHaveAttribute('href', `/bidding?pkg=${PKG_ID}`);

    await user.click(screen.getByRole('button', { name: 'Liên kết gói thầu có sẵn' }));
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
