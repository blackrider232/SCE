import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HallTemplateId, IsoDate } from '@/core/brand';
import { renderUi, testAppContext, withAppContext } from '@/components/ui/__tests__/helpers';
import { dispatch } from '@/core/commands/dispatch';
import { testActor, PTDN } from '@/core/testing/actors';
import { CHAIR_DEPARTMENTS } from '../domain/schemas';
import { EventForm } from '../components/event-form';
import type { EventHallOption } from '../components/plan-context';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/core/commands/dispatch', () => ({ dispatch: vi.fn() }));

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
    vi.mocked(dispatch).mockReset();
    vi.mocked(dispatch).mockResolvedValue({ ok: true, value: {}, inverse: null } as never);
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
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith('progress.createEvent', expect.objectContaining({
      draft: expect.objectContaining({
        name: 'Sự kiện ngoài hội trường',
        location: 'Khách sạn JW Marriott Hà Nội',
      }),
    }));
  });
});
