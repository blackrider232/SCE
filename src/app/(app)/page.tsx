import type { Metadata } from 'next';
import { Alert } from '@/components/ui';
import { PlatformHome } from '@/components/shell/home';
import { loadShellModel } from '@/components/shell/load-shell';
import { requestContext } from '@/core/auth/server';
import { can } from '@/core/permissions';
import { biddingHomeDigest } from '@/features/bidding/server';
import { homeDigest } from '@/features/progress/server';

export const metadata: Metadata = { title: 'Trang chủ' };

export default async function HomePage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const ctx = await requestContext();
  const [model, widgets, bidding, { denied }] = await Promise.all([
    loadShellModel(),
    homeDigest(ctx),
    biddingHomeDigest(ctx),
    searchParams,
  ]);
  const notice = denied === '1'
    ? <Alert tone="warning" title="Bạn không có quyền mở trang đó">Chọn một ứng dụng bên dưới, hoặc nhờ quản trị viên cấp thêm quyền.</Alert>
    : undefined;
  return (
    <PlatformHome
      model={model}
      widgets={can(ctx.actor, 'progress.read') ? widgets : null}
      bidding={bidding}
      notice={notice}
    />
  );
}
