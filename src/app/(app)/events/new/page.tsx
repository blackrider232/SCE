import { redirect } from 'next/navigation';
import { requestContext } from '@/core/auth/server';
import { NewEvent } from '@/features/progress';
import { screenData } from '@/features/progress/server';
import { listHallTemplates } from '@/features/venue/server';

export default async function NewEventPage() {
  const ctx = await requestContext();
  const halls = await listHallTemplates(ctx).then((hs) => hs.map(({ id, name, location }) => ({ id, name, location })), () => []);
  const { createDepartments, today, hallTemplates } = await screenData(ctx, [], [], halls);
  if (createDepartments.length === 0) redirect('/events?denied=1');
  return <NewEvent departments={createDepartments} hallTemplates={hallTemplates} today={today} />;
}
