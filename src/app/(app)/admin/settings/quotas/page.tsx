import type { Metadata } from 'next';
import { requestContext } from '@/core/auth/server';
import { SettingsForm } from '@/features/core';

export const metadata: Metadata = { title: 'Định mức & báo cáo' };

export default async function QuotasPage() {
  const ctx = await requestContext();
  return (
    <div>
      <SettingsForm settings={ctx.settings} section="quotas" />
    </div>
  );
}
