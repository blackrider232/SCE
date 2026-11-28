import type { AlertProps, IconName } from './kit.types';
import type { Tone } from '@/core/vocab';
import { Icon } from './icons';
import { Alert as ShadcnAlert, AlertDescription, AlertTitle } from './shadcn/alert';

const LOOK: Record<AlertProps['tone'], { tone: Tone; icon: IconName; label: string }> = {
  info: { tone: 'blue', icon: 'info', label: 'Thông tin' },
  success: { tone: 'emerald', icon: 'circle-check', label: 'Thành công' },
  warning: { tone: 'amber', icon: 'alert-triangle', label: 'Cảnh báo' },
  danger: { tone: 'red', icon: 'circle-x', label: 'Lỗi' },
};

/** A shadcn/ui Alert tinted by tone, with a distinct icon per tone, so the meaning never rests on colour alone. */
export function Alert({ tone, title, children, action }: AlertProps) {
  const look = LOOK[tone];
  return (
    <ShadcnAlert variant="tone" role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'} data-tone={look.tone}>
      <Icon name={look.icon} size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 basis-56">
        <span className="sr-only">{look.label}: </span>
        {title && <AlertTitle>{title}</AlertTitle>}
        <AlertDescription>{children}</AlertDescription>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </ShadcnAlert>
  );
}
