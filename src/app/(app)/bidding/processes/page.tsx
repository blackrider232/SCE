import type { Metadata } from 'next';
import { requestContext } from '@/core/auth/server';
import { can } from '@/core/permissions';
import { ProcessesScreen } from '@/features/bidding';
import { readBidding } from '@/features/bidding/server';

export const metadata: Metadata = { title: 'Quy trình mẫu' };

export default async function BiddingProcessesPage() {
  const ctx = await requestContext();
  const data = await readBidding(ctx);
  return <ProcessesScreen processes={data.processes} packages={data.packages} canManage={can(ctx.actor, 'bidding.templates')} />;
}
