'use client';

import { Alert, Button } from '@/components/ui';
import { navigateAfterAuth } from '@/core/auth/flows';
import { AuthCard } from './auth-card';
import { AuthSignOut } from './auth-sign-out';

/** /pending: what an unfinished account can do. The status comes from the session's gate, never from the URL. */
export function PendingScreen({ status }: { status: 'pending' | 'locked' }) {
  const locked = status === 'locked';
  return (
    <AuthCard
      title={locked ? 'Tài khoản đã bị khóa' : 'Tài khoản đang chờ phê duyệt'}
      subtitle={locked ? 'Bạn chưa thể vào hệ thống bằng tài khoản này.' : 'Quản trị viên cần duyệt trước khi bạn dùng được hệ thống.'}
    >
      <div className="space-y-4">
        <Alert tone={locked ? 'danger' : 'info'}>
          {locked
            ? 'Liên hệ quản trị viên của Trung tâm để được mở khóa. Sau khi mở khóa, tải lại trang này.'
            : 'Tài khoản của bạn chưa được kích hoạt. Khi quản trị viên duyệt, tải lại trang này để vào hệ thống.'}
        </Alert>
        <div className="pt-3">
          <Button type="button" size="lg" block onClick={() => navigateAfterAuth('/pending')}>Tải lại trang</Button>
        </div>
        <AuthSignOut />
      </div>
    </AuthCard>
  );
}
