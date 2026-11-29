import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { TaskFlow } from '@/features/tasks/task-flow';
import { exchangeSession } from '@/lib/session';

export default async function TaskPage({ params }: PageProps<'/[locale]/tasks/[reservationId]'>) {
  await exchangeSession();
  const [{ reservationId }, t] = await Promise.all([params, getTranslations('tasks')]);
  return (
    <>
      <PageHeader title={t('flowTitle')} />
      <TaskFlow id={reservationId} />
    </>
  );
}
