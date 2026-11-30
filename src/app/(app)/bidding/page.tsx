import type { Metadata } from 'next';
import { requestContext } from '@/core/auth/server';
import { parseUuid } from '@/core/brand';
import { todayVN } from '@/core/dates';
import { can } from '@/core/permissions';
import { BiddingBoard } from '@/features/bidding';
import { readBidding } from '@/features/bidding/server';
import { officersFor } from './officers';

export const metadata: Metadata = { title: 'Nhiệm vụ & gói thầu' };

export default async function BiddingPage({ searchParams }: { searchParams: Promise<{ event?: string; pkg?: string }> }) {
  const [{ event, pkg }, ctx] = await Promise.all([searchParams, requestContext()]);
  const { actor } = ctx;
  const manageAll = can(actor, 'bidding.manage', { departments: [] });
  const name = actor.profile.fullname || actor.profile.email;
  const perms = {
    manageAll,
    work: can(actor, 'bidding.work'),
    canManageTemplates: can(actor, 'bidding.templates'),
    readActivity: can(actor, 'bidding.activity.read'),
    departmentScope: actor.profile.role === 'user' || actor.profile.role === 'dept_leader' ? actor.profile.department : null,
    ownerScope: actor.profile.role === 'user' ? name : null,
  };
  const [data, officers] = await Promise.all([readBidding(ctx), officersFor(ctx, can(actor, 'bidding.manage'))]);
  const me = { id: actor.profile.id, name };
  const initialEventId = parseUuid<'Event'>(event ?? '') ?? null;
  const initialPackageId = parseUuid<'BidPackage'>(pkg ?? '') ?? null;
  return <BiddingBoard data={data} today={todayVN(ctx.now)} me={me} perms={perms} officers={officers} initialEventId={initialEventId} initialPackageId={initialPackageId} />;
}
