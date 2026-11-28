import type { Metadata } from 'next';
import { EmptyState } from '@/components/ui';
import { renderSettingsSections } from '@/components/shell/load-shell';
import { requestContext } from '@/core/auth/server';

export const metadata: Metadata = { title: 'Hòm thư gửi thư' };

// The settings other features plug in (settingsSections slot): today the mailboxes invitations are sent from.
export default async function IntegrationsPage() {
  const ctx = await requestContext();
  const sections = renderSettingsSections(ctx);
  return (
    <div className="space-y-4">
      {sections.length > 0 ? sections : <EmptyState icon="mail" title="Chưa có mục nào để cấu hình" text="Bạn chưa được cấp quyền quản lý hòm thư gửi thư." />}
    </div>
  );
}
