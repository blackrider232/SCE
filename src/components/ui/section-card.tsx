import { useId } from 'react';
import type { SectionCardProps } from './kit.types';
import { Icon } from './icons';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from './shadcn/card';

/**
 * A titled panel: a shadcn/ui Card rendered as a <section>. The icon is a small inline glyph before the title, never a
 * tinted tile, so colour on a page always means a status. `accent` is accepted for compatibility and ignored.
 */
export function SectionCard({ title, subtitle, icon, actions, children }: SectionCardProps) {
  const titleId = useId();
  return (
    <Card asChild>
      <section aria-labelledby={titleId}>
        <CardHeader className="min-h-11 border-b border-line py-3 pt-3">
          <div className="flex min-w-0 flex-1 basis-56 items-start gap-2">
            {icon && <Icon name={icon} size={16} className="mt-0.75 shrink-0 text-ink-muted" />}
            <div className="min-w-0">
              <CardTitle id={titleId}>{title}</CardTitle>
              {subtitle && <CardDescription>{subtitle}</CardDescription>}
            </div>
          </div>
          {actions && <CardAction>{actions}</CardAction>}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </section>
    </Card>
  );
}
