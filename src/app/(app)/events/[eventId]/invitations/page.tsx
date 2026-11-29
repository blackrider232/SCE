import { notFound } from 'next/navigation';
import { requestContext } from '@/core/auth/server';
import { parseUuid } from '@/core/brand';
import { InvitationsPage } from '@/features/comms';
import { invitationScreenData } from '@/features/comms/server';

export default async function InvitationsRoute({ params, searchParams }: {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const id = parseUuid<'Event'>((await params).eventId);
  const sp = await searchParams;
  const retry = sp.retry;
  // ?guests=<id>,<id>: the guests chosen in the guest list; the page keeps only ids of this event's guests.
  const preselect = typeof sp.guests === 'string' ? sp.guests.split(',').filter(Boolean) : [];
  const initialMode = sp.mode === 'official' || sp.mode === 'design' ? sp.mode : 'email';
  const ctx = await requestContext();
  const data = id ? await invitationScreenData(ctx, id, typeof retry === 'string' ? retry : null) : null;
  if (!data) notFound();
  return <InvitationsPage key={`${data.retry?.campaignId ?? (preselect.join(',') || 'new')}-${initialMode}`} data={data} preselect={preselect} initialMode={initialMode} />;
}
