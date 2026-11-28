'use client';

import { useState } from 'react';
import { Button } from '@/components/ui';
import { isNasAuthRuntime, navigateAfterAuth, signOutSession } from '@/core/auth/flows';

/**
 * "Đăng xuất" under a sign-in screen's form (chờ duyệt, xác thực hai lớp): a quiet centred button that posts to
 * /auth/signout and spins until the sign-in page loads.
 */
export function AuthSignOut() {
  const [leaving, setLeaving] = useState(false);
  return (
    <form
      method="post"
      action="/auth/signout"
      className="flex justify-center"
      onSubmit={(e) => {
        if (leaving) {
          e.preventDefault();
          return;
        }
        if (isNasAuthRuntime()) {
          e.preventDefault();
          setLeaving(true);
          void signOutSession().finally(() => navigateAfterAuth('/login?notice=signed_out'));
          return;
        }
        setLeaving(true);
      }}
    >
      <Button type="submit" variant="ghost" icon="log-out" loading={leaving}>{leaving ? 'Đang đăng xuất…' : 'Đăng xuất'}</Button>
    </form>
  );
}
