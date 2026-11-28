import { notFound } from 'next/navigation';
import { requestContext } from '@/core/auth/server';
import { parseUuid } from '@/core/brand';
import { PlanView } from '@/features/progress';
import { readEventPlan, screenData } from '@/features/progress/server';
import { listTemplates } from '@/features/templates/server';

export default async function PlanPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ step?: string }> }) {
  const [{ eventId }, { step }] = await Promise.all([params, searchParams]);
  const id = parseUuid<'Event'>(eventId);
  const ctx = await requestContext();
  const plan = id ? await readEventPlan(ctx, id) : null;
  if (!plan) notFound();
  // ?step=<id> (from the overdue list) opens that step's group and scrolls to it.
  return <PlanView data={await screenData(ctx, [plan], await listTemplates(ctx))} focusStepId={parseUuid<'Step'>(step ?? '') ?? undefined} />;
}
