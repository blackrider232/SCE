'use client';

import { useState } from 'react';
import { Icon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import { useCommand } from '@/core/commands';
import type { EventId, StepId } from '@/core/brand';

/**
 * The round tick before a step in "Việc cần xử lý": completes the step (progress.setStepDone, undoable), after which
 * the refreshed list drops it. Without progress.write on the event it is shown disabled and says why.
 */
export function HomeTaskCheck({ eventId, stepId, title, canComplete }: { eventId: string; stepId: string; title: string; canComplete: boolean }) {
  const run = useCommand();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (!canComplete || busy || done) return;
    setBusy(true);
    setDone(true);
    const ok = await run('progress.setStepDone', { eventId: eventId as EventId, stepId: stepId as StepId, done: true }, { success: `Đã hoàn thành "${title}"` });
    if (!ok) setDone(false);
    setBusy(false);
  };
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-disabled={!canComplete || undefined}
      aria-label={`Hoàn thành: ${title}`}
      title={canComplete ? 'Đánh dấu hoàn thành' : 'Bạn không có quyền cập nhật tiến độ sự kiện này'}
      onClick={() => void toggle()}
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-full',
        canComplete ? 'group cursor-pointer' : 'cursor-not-allowed opacity-50',
      )}
    >
      <span
        className={cn(
          'flex size-4.5 items-center justify-center rounded-full border-2 transition-colors',
          done ? 'border-primary bg-primary text-on-primary' : 'border-line-strong text-transparent',
          canComplete && !done && 'group-hover:border-primary',
        )}
      >
        <Icon name="check" size={12} />
      </span>
    </button>
  );
}
