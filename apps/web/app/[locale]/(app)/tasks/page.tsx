import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { TaskFeed } from '@/features/tasks/task-feed';
import { exchangeSession } from '@/lib/session';

export default async function TasksPage() {
  await exchangeSession();
  const t = await getTranslations('tasks');
  return (
    <>
      <PageHeader title={t('title')} />
      <TaskFeed />
    </>
  );
}
