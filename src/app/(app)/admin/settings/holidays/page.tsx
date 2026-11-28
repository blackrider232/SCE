import type { Metadata } from 'next';
import { requestContext } from '@/core/auth/server';
import { todayVN } from '@/core/dates';
import { can } from '@/core/permissions';
import { HolidaysEditor } from '@/features/core';

export const metadata: Metadata = { title: 'Ngày nghỉ lễ' };

export default async function HolidaysPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const [ctx, { year: rawYear }] = await Promise.all([requestContext(), searchParams]);
  const thisYear = Number(todayVN(ctx.now).slice(0, 4));
  const years = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2];
  const year = years.find((y) => String(y) === rawYear) ?? thisYear;
  return (
    <div>
      <HolidaysEditor year={year} years={years} canEdit={can(ctx.actor, 'core.holidays.edit')} />
    </div>
  );
}
