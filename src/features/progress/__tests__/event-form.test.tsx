import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HallTemplateId, IsoDate, UserId } from '@/core/brand';
import { renderUi, testAppContext, withAppContext } from '@/components/ui/__tests__/helpers';
import { testActor, PTDN, XTDT } from '@/core/testing/actors';
import { CHAIR_DEPARTMENTS } from '../domain/schemas';
import { EventForm } from '../components/event-form';
import { NewEvent } from '../components/new-event';
import type { EventHallOption, Officer } from '../components/plan-context';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push, replace: vi.fn() }) }));
const dispatch = vi.fn();
vi.mock('@/core/commands/dispatch', () => ({ dispatch: (...a: unknown[]) => dispatch(...a) }));

const HALL_NCC: EventHallOption = {
  id: 'a0000000-0000-4000-8000-000000000001' as HallTemplateId,
  name: 'Trung tâm Hội nghị Quốc gia (NCC)',
  location: 'Đại lộ Thăng Long, phường Từ Liêm, thành phố Hà Nội',
};
const HALL_UBND: EventHallOption = {
  id: 'a0000000-0000-4000-8000-000000000002' as HallTemplateId,
  name: 'Hội trường Tầng 3 UBND Thành phố',
  location: 'Số 12 Lê Lai, phường Hoàn Kiếm, thành phố Hà Nội',
};

const form = (profile: ReturnType<typeof testActor>['profile'], hallTemplates?: ReadonlyArray<EventHallOption>, onDone = vi.fn()) =>
  renderUi(withAppContext(
    <EventForm departments={CHAIR_DEPARTMENTS} hallTemplates={hallTemplates} today={'2026-11-04' as IsoDate} onDone={onDone} onCancel={vi.fn()} />,
    { ...testAppContext(), profile },
  ));

describe('event wizard default department (m2 §1.7, review finding 4)', () => {
  beforeEach(() => {
    push.mockReset();
    dispatch.mockReset();
    dispatch.mockResolvedValue({ ok: true, value: {}, inverse: null } as never);
  });

  it('is Phòng Xúc tiến đầu tư for an actor with no department, such as an admin', () => {
    form(testActor('admin', null).profile);
    expect(screen.getByRole('combobox', { name: /Phòng chủ trì/ })).toHaveValue('Phòng Xúc tiến đầu tư');
  });

  it("is the actor's own department when they have one", () => {
    form(testActor('user', PTDN).profile);
    expect(screen.getByRole('combobox', { name: /Phòng chủ trì/ })).toHaveValue(PTDN);
  });

  it('does not render Loại hình selector', () => {
    form(testActor('admin', null).profile, [HALL_NCC, HALL_UBND]);
    expect(screen.queryByRole('combobox', { name: /Loại hình/ })).not.toBeInTheDocument();
  });

  it('picks a hall template by default, hides custom input, and calls venue.setEventHall on create', async () => {
    const onDone = vi.fn();
    const { user } = form(testActor('admin', null).profile, [HALL_NCC, HALL_UBND], onDone);

    const venueSelect = screen.getByRole('combobox', { name: /Địa điểm \/ Hội trường/ });
    expect(venueSelect).toHaveValue(HALL_NCC.id);
    expect(screen.queryByRole('textbox', { name: /Nhập địa điểm khác/ })).not.toBeInTheDocument();

    await user.selectOptions(venueSelect, HALL_UBND.id);
    await user.type(screen.getByRole('textbox', { name: /Tên sự kiện/ }), 'Hội nghị Xúc tiến 2026');
    await user.click(screen.getByRole('button', { name: /Tạo sự kiện/ }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(dispatch).toHaveBeenNthCalledWith(1, 'progress.createEvent', expect.objectContaining({
      draft: expect.objectContaining({
        name: 'Hội nghị Xúc tiến 2026',
        type: 'hoi_nghi',
        location: `${HALL_UBND.name} (${HALL_UBND.location})`,
      }),
    }));
    const createdId = onDone.mock.calls[0]![0];
    expect(dispatch).toHaveBeenNthCalledWith(2, 'venue.setEventHall', {
      eventId: createdId,
      version: null,
      templateId: HALL_UBND.id,
      seats: 'release',
    });
  });

  it('reveals custom location input when "Địa điểm khác" is chosen and requires text without calling venue.setEventHall', async () => {
    const onDone = vi.fn();
    const { user } = form(testActor('admin', null).profile, [HALL_NCC, HALL_UBND], onDone);

    await user.selectOptions(screen.getByRole('combobox', { name: /Địa điểm \/ Hội trường/ }), '__other__');
    const customInput = screen.getByRole('textbox', { name: /Nhập địa điểm khác/ });
    expect(customInput).toHaveValue('');

    await user.type(screen.getByRole('textbox', { name: /Tên sự kiện/ }), 'Sự kiện ngoài hội trường');
    await user.click(screen.getByRole('button', { name: /Tạo sự kiện/ }));
    expect(await screen.findByText('Vui lòng nhập địa điểm tổ chức')).toBeInTheDocument();
    expect(dispatch).not.toHaveBeenCalled();

    await user.type(customInput, 'Khách sạn JW Marriott Hà Nội');
    await user.click(screen.getByRole('button', { name: /Tạo sự kiện/ }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenNthCalledWith(1, 'progress.createEvent', expect.objectContaining({
      draft: expect.objectContaining({
        name: 'Sự kiện ngoài hội trường',
        location: 'Khách sạn JW Marriott Hà Nội',
      }),
    }));
    expect(dispatch).toHaveBeenNthCalledWith(2, 'comms.provisionForm', expect.objectContaining({ eventId: expect.any(String) }));
  });
});

describe('NewEvent 2-step wizard: work-group assignment gate', () => {
  const OFFICERS: Officer[] = [
    { id: '10000000-0000-4000-8000-000000000001' as UserId, name: 'Nguyễn Văn An', department: XTDT },
    { id: '10000000-0000-4000-8000-000000000002' as UserId, name: 'Trần Thị Bình', department: XTDT },
  ];

  const wizard = () =>
    renderUi(
      withAppContext(
        <NewEvent
          departments={CHAIR_DEPARTMENTS}
          hallTemplates={[HALL_NCC, HALL_UBND]}
          officers={OFFICERS}
          canAssign
          today={'2026-11-04' as IsoDate}
        />,
        { ...testAppContext(), profile: testActor('admin', null).profile },
      ),
    );

  beforeEach(() => {
    push.mockReset();
    dispatch.mockReset();
    dispatch.mockResolvedValue({ ok: true, value: {}, inverse: null } as never);
  });

  it('transitions to Step 2 with cleared placeholder leads without calling createEvent prematurely, and blocks while unassigned', async () => {
    const { user } = wizard();

    await user.type(screen.getByRole('textbox', { name: /Tên sự kiện/ }), 'Hội nghị Xúc tiến Hà Nội 2026');
    await user.click(screen.getByRole('button', { name: /Tiếp tục: Phân công nhóm việc/ }));

    expect(await screen.findByText('Nhóm 1: Công tác đấu thầu & lựa chọn nhà thầu')).toBeInTheDocument();
    expect(screen.getByText('Nhóm 2: Khách mời và lễ tân')).toBeInTheDocument();
    expect(dispatch).not.toHaveBeenCalled();

    // Every group lead selector starts unassigned (placeholder labels are stripped)
    const g1Lead = screen.getByRole('combobox', { name: /Chủ trì nhóm "Nhóm 1: Công tác đấu thầu & lựa chọn nhà thầu"/ });
    const g2Lead = screen.getByRole('combobox', { name: /Chủ trì nhóm "Nhóm 2: Khách mời và lễ tân"/ });
    expect(g1Lead).toHaveValue('');
    expect(g2Lead).toHaveValue('');

    // Nhóm 1 (Đấu thầu) is single-lead only: no "Thêm nhiệm vụ" button, becomes ready once 1 officer is picked
    expect(screen.queryByRole('button', { name: /Thêm nhiệm vụ vào "Nhóm 1: Công tác đấu thầu & lựa chọn nhà thầu"/ })).toBeNull();
    await user.selectOptions(g1Lead, `officer:${OFFICERS[0]!.id}`);
    expect(screen.getByText('Đã giao 1 chủ trì · Đồng bộ từ Đấu thầu')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Hoàn tất & Tạo sự kiện/ }));
    expect(dispatch).not.toHaveBeenCalled();
    expect(screen.getByText(/Hệ thống chưa cho phép tạo sự kiện nếu còn nhóm việc hoặc nhiệm vụ chưa có người chủ trì/)).toBeInTheDocument();
  });

  it('supports adding custom work groups and tasks, and creates event + groups only after every item has a lead', async () => {
    const { user } = wizard();

    // Uncheck standard template so we build & verify custom work groups + tasks + assignment end-to-end cleanly
    await user.click(screen.getByRole('checkbox', { name: /Áp dụng quy trình chuẩn SCE/ }));
    await user.type(screen.getByRole('textbox', { name: /Tên sự kiện/ }), 'Diễn đàn Đầu tư 2026');
    await user.click(screen.getByRole('button', { name: /Tiếp tục: Phân công nhóm việc/ }));

    expect(await screen.findByText('Chưa có nhóm việc nào cho sự kiện mới')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Hoàn tất & Tạo sự kiện/ }));
    expect(dispatch).not.toHaveBeenCalled();

    // Add a custom work group without a lead first, then add 2 tasks
    await user.click(screen.getAllByRole('button', { name: /Thêm nhóm việc/ })[0]!);
    const groupDialog = await screen.findByRole('dialog', { name: /Thêm nhóm việc/ });
    await user.type(within(groupDialog).getByRole('textbox', { name: /Tên nhóm việc/ }), 'Nhóm Lễ tân & Hậu cần');
    await user.click(within(groupDialog).getByRole('button', { name: /Lưu nhóm việc/ }));

    // Add Task 1 (assigned to Nguyễn Văn An via officer picker)
    await user.click(await screen.findByRole('button', { name: /Thêm nhiệm vụ vào "Nhóm Lễ tân & Hậu cần"/ }));
    const step1Dialog = await screen.findByRole('dialog', { name: /Thêm nhiệm vụ cụ thể/ });
    await user.type(within(step1Dialog).getByRole('textbox', { name: /Tên nhiệm vụ/ }), 'Đón tiếp đại biểu VIP');
    await user.selectOptions(within(step1Dialog).getByRole('combobox', { name: /Cán bộ chủ trì/ }), OFFICERS[0]!.id);
    await user.click(within(step1Dialog).getByRole('button', { name: /Lưu nhiệm vụ/ }));

    // Add Task 2 (unassigned initially -> must still block event creation)
    await user.click(screen.getByRole('button', { name: /Thêm nhiệm vụ vào "Nhóm Lễ tân & Hậu cần"/ }));
    const step2Dialog = await screen.findByRole('dialog', { name: /Thêm nhiệm vụ cụ thể/ });
    await user.type(within(step2Dialog).getByRole('textbox', { name: /Tên nhiệm vụ/ }), 'Chuẩn bị tài liệu hội nghị');
    await user.click(within(step2Dialog).getByRole('button', { name: /Lưu nhiệm vụ/ }));

    // Assign group lead via inline picker (Task 2 is still unassigned -> must block!)
    await user.selectOptions(
      screen.getByRole('combobox', { name: /Chủ trì nhóm "Nhóm Lễ tân & Hậu cần"/ }),
      `officer:${OFFICERS[1]!.id}`,
    );
    await user.click(screen.getByRole('button', { name: /Hoàn tất & Tạo sự kiện/ }));
    expect(dispatch).not.toHaveBeenCalled();

    // Use 1-click "Gán cho cả nhóm" to assign remaining unassigned task (Task 2) to Trần Thị Bình
    await user.click(screen.getByRole('button', { name: /Gán cho cả nhóm/ }));
    expect(screen.getByText(/Sẵn sàng tạo sự kiện/)).toBeInTheDocument();

    // Now finish creating the event
    await user.click(screen.getByRole('button', { name: /Hoàn tất & Tạo sự kiện/ }));
    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(4));

    expect(dispatch).toHaveBeenNthCalledWith(1, 'progress.createEvent', expect.objectContaining({
      draft: expect.objectContaining({
        name: 'Diễn đàn Đầu tư 2026',
        applyStandardTemplate: false,
      }),
    }));
    const createdId = dispatch.mock.calls[0]![1] as { id: string };
    expect(dispatch).toHaveBeenNthCalledWith(2, 'progress.createGroups', {
      eventId: createdId.id,
      groups: [
        expect.objectContaining({
          name: 'Nhóm Lễ tân & Hậu cần',
          leadPerson: 'Trần Thị Bình',
          steps: [
            expect.objectContaining({ name: 'Đón tiếp đại biểu VIP', assigneeUserId: OFFICERS[0]!.id, assignee: 'Nguyễn Văn An' }),
            expect.objectContaining({ name: 'Chuẩn bị tài liệu hội nghị', assigneeUserId: OFFICERS[1]!.id, assignee: 'Trần Thị Bình' }),
          ],
        }),
      ],
    });
    expect(dispatch).toHaveBeenNthCalledWith(3, 'venue.setEventHall', {
      eventId: createdId.id,
      version: null,
      templateId: HALL_NCC.id,
      seats: 'release',
    });
    expect(dispatch).toHaveBeenNthCalledWith(4, 'comms.provisionForm', { eventId: createdId.id });
    expect(push).toHaveBeenCalledWith(`/events/${createdId.id}/plan`);
  });
});
