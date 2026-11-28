import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderUi } from '@/components/ui/__tests__/helpers';
import { HomeTaskCheck } from '../home-task-check';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => '/' }));
const dispatch = vi.hoisted(() => vi.fn(async () => ({ ok: true, value: {}, unaudited: null })));
vi.mock('@/core/commands/dispatch', () => ({ dispatch }));

const EVENT = '00000000-0000-4000-8000-000000000001';
const STEP = '00000000-0000-4000-8000-000000000002';

describe('Việc cần xử lý: tick a step off from the home screen', () => {
  it('completes the step when the actor may update the event', async () => {
    const { user } = renderUi(<HomeTaskCheck eventId={EVENT} stepId={STEP} title="Viết và gửi Giấy mời" canComplete />);
    const box = screen.getByRole('checkbox', { name: 'Hoàn thành: Viết và gửi Giấy mời' });
    expect(box).toHaveAttribute('aria-checked', 'false');
    await user.click(box);
    expect(dispatch).toHaveBeenCalledWith('progress.setStepDone', { eventId: EVENT, stepId: STEP, done: true });
    expect(box).toHaveAttribute('aria-checked', 'true');
  });

  it('is disabled, and sends nothing, without the right to update the event', async () => {
    dispatch.mockClear();
    const { user } = renderUi(<HomeTaskCheck eventId={EVENT} stepId={STEP} title="Báo cáo" canComplete={false} />);
    const box = screen.getByRole('checkbox', { name: 'Hoàn thành: Báo cáo' });
    expect(box).toHaveAttribute('aria-disabled', 'true');
    await user.click(box);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
