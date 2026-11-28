import type { EmptyStateProps } from './kit.types';
import { Icon } from './icons';

export function EmptyState({ icon, title, text, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-4 py-10 text-center">
      <span className="mb-1 flex size-10 items-center justify-center rounded-card border border-line bg-surface-2 text-ink-muted">
        <Icon name={icon} size={18} />
      </span>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {text && <p className="max-w-md text-sm text-ink-muted">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
