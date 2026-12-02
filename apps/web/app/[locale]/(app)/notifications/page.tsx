import { notificationIdParam } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/shell/page-header';
import { NotificationList } from '@/features/notifications/notification-list';
import { single, type SearchParam } from '@/lib/search-param';
import { exchangeSession } from '@/lib/session';

interface NotificationsPageProps {
  readonly searchParams: Promise<{ readonly cursor?: SearchParam }>;
}

export default async function NotificationsPage({ searchParams }: NotificationsPageProps) {
  const session = await exchangeSession();
  if (!session.features.notifications) notFound();
  const [t, query] = await Promise.all([getTranslations('notifications'), searchParams]);
  const cursor = notificationIdParam.safeParse(single(query.cursor));
  return (
    <>
      <PageHeader title={t('title')} />
      <NotificationList cursor={cursor.success ? cursor.data : undefined} />
    </>
  );
}
