import { requestContext } from '@/core/auth/server';
import { todayVN } from '@/core/dates';
import { PrintBiddingReport } from '@/features/bidding';
import { readBidding } from '@/features/bidding/server';

export default async function PrintBiddingPage() {
  const ctx = await requestContext();
  return <PrintBiddingReport data={await readBidding(ctx)} today={todayVN(ctx.now)} />;
}
