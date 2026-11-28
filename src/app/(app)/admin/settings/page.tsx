import type { Metadata } from 'next';
import { requestContext } from '@/core/auth/server';
import { DepartmentsCard, SettingsForm } from '@/features/core';

export const metadata: Metadata = { title: 'Đơn vị & phòng ban' };

// One concern per page in the Quản trị sidebar: here, the name the Centre prints and its departments.
export default async function SettingsPage() {
  const ctx = await requestContext();
  return (
    <div className="space-y-4">
      <SettingsForm settings={ctx.settings} section="agency" />
      <DepartmentsCard />
    </div>
  );
}
