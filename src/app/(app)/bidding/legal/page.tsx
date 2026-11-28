import type { Metadata } from 'next';
import { requestContext } from '@/core/auth/server';
import { can } from '@/core/permissions';
import { LegalScreen } from '@/features/bidding';
import { listLegalDocs } from '@/features/bidding/server';

export const metadata: Metadata = { title: 'Văn bản pháp lý' };

export default async function BiddingLegalPage() {
  const ctx = await requestContext();
  return <LegalScreen docs={await listLegalDocs(ctx)} canManage={can(ctx.actor, 'bidding.templates')} />;
}
