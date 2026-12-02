import { targetKind, taskSort } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/shell/page-header';
import { TaskFeed } from '@/features/tasks/task-feed';
import { single, type SearchParam } from '@/lib/search-param';
import { exchangeSession } from '@/lib/session';

interface TasksPageProps {
  readonly searchParams: Promise<{ readonly kind?: SearchParam; readonly sort?: SearchParam }>;
}

export default async function TasksPage({ searchParams }: TasksPageProps) {
  const session = await exchangeSession();
  const [t, query] = await Promise.all([getTranslations('tasks'), searchParams]);
  const kind = targetKind.safeParse(single(query.kind));
  const sort = taskSort.safeParse(single(query.sort));
  return (
    <>
      <PageHeader title={t('title')} />
      <TaskFeed
        filters={
          session.features.feedFilters
            ? {
                kind: kind.success ? kind.data : undefined,
                sort: sort.success ? sort.data : undefined,
              }
            : undefined
        }
      />
    </>
  );
}
